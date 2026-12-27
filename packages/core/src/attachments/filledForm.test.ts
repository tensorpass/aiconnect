// The saved values of a PDF form, as a model that does not read PDFs receives them. pdf.js reads PDFs written here, in
// its build for Node.js; the drawing of a page needs a browser, so a stand-in takes its place.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, before, test } from 'node:test';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { decodeBase64Text } from '../chatContent.ts';

// pdf.js with pages that draw nothing.
async function loadPdfJs() {
  return { OPS: pdfjs.OPS, getDocument: (source: { data: Uint8Array }) => {
    const loading = pdfjs.getDocument({ ...source, verbosity: 0 });
    const promise = loading.promise.then((pdf) => ({ numPages: pdf.numPages, getPage: async (number: number) =>
      Object.assign(await pdf.getPage(number), { render: () => ({ promise: Promise.resolve() }) }) }));
    return { promise, destroy: () => loading.destroy() };
  } };
}
Object.assign(globalThis, { filledFormTest: { loadPdfJs } });

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith('/pdfPrep.ts') && specifier === './pdfModule.ts') {
      const module = 'export const { loadPdfJs } = globalThis.filledFormTest;';
      return { url: `data:text/javascript,${encodeURIComponent(module)}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { partsForModel, prepareAttachment } = await import('./preparedAttachment.ts');

const canvas = {
  getContext: () => ({ drawImage: () => undefined }),
  toBlob: (done: (blob: Blob) => void, type: string) => done(new Blob(['page'], { type })),
};

class FormFileReader {
  result = '';
  onload: () => void = () => undefined;
  readAsDataURL(blob: Blob) {
    void blob.arrayBuffer().then((bytes) => {
      this.result = `data:${blob.type};base64,${Buffer.from(bytes).toString('base64')}`;
      this.onload();
    });
  }
}

before(() => Object.assign(globalThis, { document: { createElement: () => canvas }, FileReader: FormFileReader }));
after(() => ['document', 'FileReader', 'filledFormTest'].forEach((name) => Reflect.deleteProperty(globalThis, name)));

const stream = (content: string) => `<< /Length ${content.length} >> stream\n${content}\nendstream`;

const write = (x: number, y: number, text: string, font = 'F') => `BT /${font} 12 Tf ${x} ${y} Td (${text}) Tj ET\n`;

// A font whose codes 200 and 201, in octal, write the two letters of the Hebrew word for name.
const HEBREW = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /FirstChar 128 /LastChar 129 /Widths [600 600] '
  + '/Encoding << /Differences [128 /afii57677 /afii57689] >> >>';

// A form field: its name, its box on the page and the entries that give its type and its value.
const field = (name: string, box: string, entries: string) =>
  `<< /Type /Annot /Subtype /Widget /T (${name}) /Rect [${box}] ${entries} >>`;
const text = (name: string, box: string, value: string, entries = '') =>
  field(name, box, `/FT /Tx /V (${value}) ${entries}`);
const box = (name: string, place: string, state: 'On' | 'Off', entries = '') =>
  field(name, place, `/FT /Btn /V /${state} /AS /${state} /AP << /N << /On 5 0 R /Off 5 0 R >> >> ${entries}`);

// A PDF of one page of 600 by 800 points with the content and the fields given, and the groups they belong to.
function form(content: string, fields: string[], page = '', groups: string[] = []): File {
  const references = fields.map((_, index) => `${6 + index} 0 R`).join(' ');
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [${references}] >> >>`,
    '<< /Type /Pages /Kids [4 0 R] /Count 1 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F 3 0 R /H ${HEBREW} >> >> `
      + `/Contents 5 0 R /Annots [${references}] ${page} >>`,
    stream(content),
    ...fields,
    ...groups,
  ];
  const body = objects.map((object, index) => `${index + 1} 0 obj ${object} endobj\n`).join('');
  return new File([`%PDF-1.7\n${body}trailer << /Root 1 0 R /Size ${objects.length + 1} >>\n%%EOF\n`], 'form.pdf');
}

// What a model without native PDFs receives of the form: its text, without the spaces that only lay it out, the count
// of its images and the count of pages left out.
async function sentTo(image: boolean, file: File) {
  const attachment = await prepareAttachment(file, 'pdf', 'application/pdf');
  const { parts, unread } = await partsForModel([attachment], { image, pdf: false });
  const texts = parts.flatMap((part) => (part.type === 'file' ? [decodeBase64Text(part.url.split(',')[1])] : []));
  return { text: texts.join().replace(/ +/g, ' '), images: parts.length - texts.length, unread };
}

// The text of a form whose page has a text of its own, which goes alone and is the same with and without images.
async function sent(file: File) {
  const received = await sentTo(true, file);
  assert.deepEqual({ images: received.images, unread: received.unread }, { images: 0, unread: 0 });
  assert.deepEqual(await sentTo(false, file), received);
  return received;
}

const TITLE = write(50, 740, 'Expense reimbursement request');
const HEAD = '[Page 1]\nExpense reimbursement request\n';

test('two copies of a form with different amounts reach the model with their amounts', async () => {
  const content = TITLE + write(50, 700, 'Total amount \\(USD\\):');
  for (const amount of ['1250', '9800']) {
    const { text: received } = await sent(form(content, [text('total', '180 694 300 714', amount)]));
    assert.equal(received, `${HEAD}Total amount (USD): ${amount}`);
  }
});

test('each value follows the label of its line, whatever the order of the fields', async () => {
  const content = TITLE + write(50, 700, 'First name:') + write(300, 700, 'Last name:') + write(50, 660, 'Fares:');
  const { text: received } = await sent(form(content, [
    text('second fare', '220 654 300 674', '40'),
    text('last', '370 694 560 714', 'Lovelace'),
    text('first fare', '120 654 200 674', '30'),
    text('first', '120 694 280 714', 'Ada'),
  ]));
  assert.equal(received, `${HEAD}First name: Ada Last name: Lovelace\nFares: 30 40`);
});

test('a value on a line of its own follows the label above it', async () => {
  const content = TITLE + write(50, 700, 'Name') + write(300, 700, 'Notes');
  const { text: received } = await sent(form(content, [
    text('name', '50 674 280 694', 'Ada'),
    text('notes', '300 634 560 694', 'By train\\rand by bus'),
  ]));
  assert.equal(received, `${HEAD}Name Ada Notes By train\nand by bus`);
});

test('a value follows its label on a page turned on its side', async () => {
  const content = `0 1 -1 0 600 0 cm ${write(50, 500, 'Total amount in USD:')}`;
  const { text: received } = await sent(form(content, [text('total', '86 180 106 300', '1250')], '/Rotate 90'));
  assert.equal(received, '[Page 1]\nTotal amount in USD: 1250');
});

test('a value follows a Hebrew label, which stands at its right', async () => {
  const content = TITLE + write(500, 700, '\\200\\201', 'H') + write(500, 660, '\\200\\201', 'H');
  const { text: received } = await sent(form(content, [
    text('name', '350 694 490 714', 'Ada'), box('agreed', '540 658 554 672', 'On'),
  ]));
  assert.equal(received, `${HEAD}\u05E9\u05DD Ada\n[x] \u05E9\u05DD`);
});

// The next four layouts are those of the W-9 form of the IRS.
test('a value follows the caption right above its box, not the text of the column beside it', async () => {
  const content = TITLE + write(50, 700, 'However, for a resident alien,') + write(300, 723, 'Social security number')
    + write(50, 660, 'see the instructions.');
  const { text: received } = await sent(form(content, [text('number', '300 692 400 714', '123')]));
  const column = 'However, for a resident alien,\nSocial security number 123\nsee the instructions.';
  assert.equal(received, `${HEAD}${column}`);
});

test('a value follows a caption of two lines whose second line is indented', async () => {
  const content = TITLE + write(56, 712, '1') + write(76, 712, 'Name of the person,')
    + write(77, 698, 'as on the return');
  const { text: received } = await sent(form(content, [text('f1_01', '50 670 500 692', 'Ada')]));
  assert.equal(received, `${HEAD}1 Name of the person,\nas on the return Ada`);
});

test('a value keeps its caption when a wider field follows it down the page', async () => {
  const content = TITLE + write(50, 700, 'City') + write(300, 716, 'Requester') + write(50, 670, 'Accounts');
  const { text: received } = await sent(form(content, [
    text('requester', '300 694 500 712', 'Ada'), text('accounts', '50 640 500 666', '42'),
  ]));
  assert.equal(received, `${HEAD}City\nRequester Ada\nAccounts 42`);
});

test('a value in a table follows the text of its row, not the heading of its column', async () => {
  const content = TITLE + write(230, 716, 'Item') + write(300, 716, 'Amount') + write(230, 700, 'Rent')
    + write(230, 676, 'Fuel');
  const { text: received } = await sent(form(content, [
    text('rent', '300 694 400 712', '100'), text('fuel', '300 670 400 688', ' '),
  ]));
  assert.equal(received, `${HEAD}Item Amount\nRent 100\nFuel`);
});

test('a value in a table whose rows are named far from it goes under the name of its field', async () => {
  const content = TITLE + write(50, 716, 'Item') + write(300, 716, 'Amount') + write(50, 700, 'Rent')
    + write(50, 676, 'Fuel');
  const { text: received } = await sent(form(content, [
    text('rent', '300 694 400 712', '100'), text('fuel', '300 670 400 688', '40'),
  ]));
  assert.equal(received, `${HEAD}Item Amount\nRent\nFuel\nrent: 100\nfuel: 40`);
});

test('a value follows the whole line above it, not the number that opens the line', async () => {
  const content = TITLE + write(50, 700, '5') + write(80, 700, 'Address');
  const { text: received } = await sent(form(content, [text('address', '50 676 300 696', '1 Main Street')]));
  assert.equal(received, `${HEAD}5 Address 1 Main Street`);
});

test('a text written up the margin takes no value of the lines it runs along', async () => {
  const margin = 'BT /F 12 Tf 0 1 -1 0 40 640 Tm (See the instructions) Tj ET\n';
  const content = TITLE + margin + write(80, 700, 'Return trip');
  const { text: received } = await sent(form(content, [box('return', '60 698 74 712', 'On')]));
  assert.equal(received, `${HEAD}See the instructions\n[x] Return trip`);
});

// The next three layouts are those of the 1040 form of the IRS.
test('a value far from the text of its line goes under the name of its field, not to the dots above it', async () => {
  const content = TITLE + write(50, 700, 'Wages') + write(300, 700, '. . . . . . . .')
    + write(50, 684, 'Other income:');
  const { text: received } = await sent(form(content, [text('other', '300 681 400 695', '1250')]));
  assert.equal(received, `${HEAD}Wages . . . . . . . .\nOther income:\nother: 1250`);
});

test('a value follows the text of its line rather than a text that starts inside its box, above it', async () => {
  const content = TITLE + write(50, 714, 'Deceased') + write(330, 714, 'YYYY') + write(50, 696, 'Other');
  const { text: received } = await sent(form(content, [
    text('f1_12', '90 692 298 710', 'Ada'), text('f1_13', '300 692 500 710', 'Grace'),
  ]));
  assert.equal(received, `${HEAD}Deceased YYYY\nOther Ada Grace`);
});

test('a tick goes with the text nearest to it, on either side', async () => {
  const content = TITLE + write(50, 700, 'Filing status') + write(50, 670, 'Return trip') + write(220, 700, 'Single');
  const { text: received } = await sent(form(content, [
    box('single', '200 698 214 712', 'On'), box('return', '120 668 134 682', 'On'),
  ]));
  assert.equal(received, `${HEAD}Filing status\nReturn trip [x]\n[x] Single`);
});

test('a value with no label near it goes under the name of its field', async () => {
  const { text: received } = await sent(form(TITLE, [
    text('total', '50 100 200 120', '1250'),
    text('f1_02', '50 60 200 80', 'Paris', '/TU (City of departure)'),
  ]));
  assert.equal(received, `${HEAD}total: 1250\nCity of departure: Paris`);
});

test('ticked and empty boxes are told apart, before the text they stand for', async () => {
  const content = TITLE + write(70, 700, 'By train') + write(170, 700, 'By car') + write(70, 670, 'Return trip');
  const radio = '/Ff 32768';
  const { text: received } = await sent(form(content, [
    box('train', '50 698 64 712', 'Off', radio),
    box('car', '150 698 164 712', 'On', radio),
    box('return', '50 668 64 682', 'On'),
  ]));
  assert.equal(received, `${HEAD}[ ] By train [x] By car\n[x] Return trip`);
});

test('a choice reaches the model as the visitor reads it in the list', async () => {
  const content = TITLE + write(50, 700, 'Country:') + write(50, 660, 'Languages:');
  const { text: received } = await sent(form(content, [
    field('country', '120 694 280 714', '/FT /Ch /Ff 131072 /V (fr) /Opt [[(fr) (France)] [(de) (Germany)]]'),
    field('languages', '120 654 280 674', '/FT /Ch /Ff 2097152 /V [(a) (h)] /Opt [[(a) (Arabic)] [(h) (Hebrew)]]'),
  ]));
  assert.equal(received, `${HEAD}Country: France\nLanguages: Arabic, Hebrew`);
});

test('a password and a value the page does not show stay out', async () => {
  const content = TITLE + write(50, 700, 'Total:');
  const { text: received } = await sent(form(content, [
    text('total', '120 694 280 714', '1250'),
    text('password', '300 694 400 714', 'secret', '/Ff 8192'),
    text('hidden', '410 694 450 714', 'hidden', '/F 2'),
    text('not viewed', '460 694 500 714', 'not viewed', '/F 32'),
    text('no size', '0 0 0 0', 'no size'),
  ]));
  assert.equal(received, `${HEAD}Total: 1250`);
});

test('a form left empty goes as its text alone', async () => {
  const content = TITLE + write(50, 700, 'Total:') + write(70, 670, 'Return trip');
  const { text: received } = await sent(form(content, [
    text('total', '120 694 280 714', ' '), box('return', '50 668 64 682', 'Off'),
  ]));
  assert.equal(received, `${HEAD}Total:\nReturn trip`);
});

test('the values of a scanned form go beside its image, and a model without images is told of the scan', async () => {
  const file = form('', [text('total', '180 694 300 714', '1250 dollars in all')]);
  const received = '[Page 1]\ntotal: 1250 dollars in all';
  assert.deepEqual(await sentTo(true, file), { text: received, images: 1, unread: 0 });
  assert.deepEqual(await sentTo(false, file), { text: received, images: 0, unread: 1 });
});

test('a model that reads PDFs receives the form whole', async () => {
  const file = form(TITLE, [text('total', '50 100 200 120', '1250')]);
  const attachment = await prepareAttachment(file, 'pdf', 'application/pdf');
  const received = await partsForModel([attachment], { image: true, pdf: true });
  assert.deepEqual(received, { parts: [attachment.part], unread: 0 });
});

test('a value outside the visible part of the page stays out', async () => {
  const content = TITLE + write(50, 700, 'Total:') + write(50, 40, 'Draft:');
  const { text: received } = await sent(form(content, [
    text('total', '120 694 280 714', '1250'),
    text('under the crop', '120 34 280 54', 'cropped'),
    text('beside the page', '610 694 700 714', 'beside'),
    text('left of the page', '-90 694 -10 714', 'left'),
  ], '/CropBox [0 100 600 800]'));
  // pdf.js leaves out the text under the crop as well.
  assert.equal(received, `${HEAD}Total: 1250`);
  const turned = `0 1 -1 0 600 0 cm ${write(150, 500, 'Total amount in USD:')}`;
  const { text: receivedTurned } = await sent(form(turned, [
    text('total', '86 280 106 400', '1250'), text('under the crop', '86 20 106 90', 'cropped'),
  ], '/Rotate 90 /CropBox [0 100 600 800]'));
  assert.equal(receivedTurned, '[Page 1]\nTotal amount in USD: 1250');
});

// The page is cut before the value, which stands at the right of its field: 60% or 80% of the field shows, and nothing
// of the value.
test('the value of a field the edge of the page cuts stays out, and its page counts as not read in full', async () => {
  const drawn = stream(write(218, 4, '1234'))
    .replace('<<', '<< /Type /XObject /Subtype /Form /BBox [0 0 250 20] /Resources << /Font << /F 3 0 R >> >>');
  const code = text('code', '200 100 450 120', '1234', '/Q 2 /AP << /N 7 0 R >>');
  const cropped = (right: number) => form(TITLE, [code], `/CropBox [0 0 ${right} 800]`, [drawn]);
  for (const image of [true, false]) {
    for (const right of [350, 360, 400]) {
      assert.deepEqual(await sentTo(image, cropped(right)), { text: HEAD.trim(), images: 0, unread: 1 });
    }
    assert.deepEqual(await sentTo(image, cropped(500)), { text: `${HEAD}code: 1234`, images: 0, unread: 0 });
  }
});

test('a page counts once for the fields its edges cut, and the values of the others still go', async () => {
  const file = form(TITLE + write(50, 700, 'Total:'), [
    text('total', '120 694 280 714', '1250'),
    text('bottom', '100 90 280 120', 'cut'),
    text('top', '300 790 400 810', 'cut'),
    text('left', '-10 600 90 620', 'cut'),
    box('right', '590 600 604 614', 'On'),
  ], '/CropBox [0 100 600 800]');
  for (const image of [true, false]) {
    assert.deepEqual(await sentTo(image, file), { text: `${HEAD}Total: 1250`, images: 0, unread: 1 });
  }
});

test('a cut field with nothing to send, empty, hidden or a password, leaves its page read in full', async () => {
  const { text: received } = await sent(form(TITLE, [
    text('empty', '550 600 650 620', ' '),
    box('box', '590 640 604 654', 'Off'),
    text('hidden', '550 660 650 680', 'hidden', '/F 2'),
    text('password', '550 690 650 710', 'secret', '/Ff 8192'),
  ]));
  assert.equal(received, HEAD.trim());
});

test('a scan with a cut field counts as its image does', async () => {
  const file = form('', [text('total', '550 600 650 620', '1250')]);
  assert.deepEqual(await sentTo(true, file), { text: '', images: 1, unread: 0 });
  assert.deepEqual(await sentTo(false, file), { text: '', images: 0, unread: 1 });
});

test('a comment without a size beside the fields leaves the form readable', async () => {
  const popup = '<< /Type /Annot /Subtype /Popup /Parent 6 0 R /Rect [0 0 0 0] >>';
  const content = TITLE + write(50, 700, 'Total:');
  const { text: received } = await sent(form(content, [text('total', '120 694 280 714', '1250'), popup]));
  assert.equal(received, `${HEAD}Total: 1250`);
});

test('a value the page already writes in the box of its field goes once', async () => {
  const apart = TITLE + write(50, 700, 'Total:') + write(124, 700, '1250');
  assert.equal((await sent(form(apart, [text('total', '120 694 280 714', '1250')]))).text, `${HEAD}Total: 1250`);
  // pdf.js reads a label and a value written side by side as one text.
  const joined = TITLE + write(50, 700, 'Total: 1250');
  assert.equal((await sent(form(joined, [text('total', '80 694 200 714', '1250')]))).text, `${HEAD}Total: 1250`);
  const lines = TITLE + write(50, 700, 'Notes:') + write(124, 700, 'By train') + write(124, 684, 'and by bus');
  const notes = text('notes', '120 676 280 714', 'By train and by bus');
  assert.equal((await sent(form(lines, [notes]))).text, `${HEAD}Notes: By train\nand by bus`);
});

test('a value the page writes elsewhere, or as a part of another value, still goes', async () => {
  const label = TITLE + write(50, 720, 'Invoice 1250') + write(50, 700, 'Claim 1250 total:');
  const total = text('total', '145 694 280 714', '1250');
  const { text: received } = await sent(form(label + write(50, 670, 'Paid:'), [
    total, text('paid', '100 664 280 684', '1250'),
  ]));
  assert.equal(received, `${HEAD}Invoice 1250\nClaim 1250 total: 1250\nPaid: 1250`);
  for (const written of ['11250', '1250,75', '-1250']) {
    const content = TITLE + write(50, 700, 'Total:') + write(124, 700, written);
    const { text: other } = await sent(form(content, [text('total', '120 694 280 714', '1250')]));
    assert.equal(other, `${HEAD}Total: ${written} 1250`);
  }
});

test('a value far from every text goes under the name of its field, not to a text of its line or a title', async () => {
  const total = (place: string) => text('f1_01', place, '1250', '/TU (Total amount)');
  const left = TITLE + write(50, 700, 'Office use');
  assert.equal((await sent(form(left, [total('480 694 560 714')]))).text, `${HEAD}Office use\nTotal amount: 1250`);
  const right = TITLE + write(450, 700, 'Office use');
  assert.equal((await sent(form(right, [total('50 694 130 714')]))).text, `${HEAD}Office use\nTotal amount: 1250`);
  assert.equal((await sent(form(TITLE, [total('180 716 300 736')]))).text, `${HEAD}Total amount: 1250`);
  const tick = box('agreed', '480 698 494 712', 'On');
  assert.equal((await sent(form(left, [tick]))).text, `${HEAD}Office use\nagreed: [x]`);
});

test('fields in a column keep their own descriptions when the texts of their lines are far', async () => {
  const content = TITLE + write(50, 700, 'Rent:') + write(50, 670, 'Fuel:');
  const { text: received } = await sent(form(content, [
    text('tax', '450 694 550 714', '1250', '/TU (Tax)'),
    text('interest', '450 664 550 684', '9800', '/TU (Interest)'),
  ]));
  assert.equal(received, `${HEAD}Rent:\nFuel:\nTax: 1250\nInterest: 9800`);
});

test('a field keeps its own description when a text near it on its line says something else', async () => {
  const content = TITLE + write(50, 700, 'Rent:') + write(50, 670, 'Fuel:');
  const file = form(content, [
    text('tax', '135 694 235 714', '1250', '/TU (Tax)'),
    text('interest', '135 664 235 684', '9800', '/TU (Interest)'),
  ]);
  for (const image of [true, false]) {
    const received = { text: `${HEAD}Rent:\nFuel:\nTax: 1250\nInterest: 9800`, images: 0, unread: 0 };
    assert.deepEqual(await sentTo(image, file), received);
  }
});

test('a field keeps its own description under a caption and beside the text of a tick', async () => {
  const content = TITLE + write(50, 700, 'Rent') + write(70, 640, 'By car');
  const { text: received } = await sent(form(content, [
    text('tax', '50 674 280 694', '1250', '/TU (Tax)'), box('train', '50 638 64 652', 'On', '/TU (By train)'),
  ]));
  assert.equal(received, `${HEAD}Rent\nBy car\nTax: 1250\nBy train: [x]`);
});

test('a description without a letter or digit names nothing, so the value follows its label or its name', async () => {
  const content = TITLE + write(50, 700, 'Rent:');
  for (const blank of ['', ' ', '...']) {
    const { text: received } = await sent(form(content, [
      text('rent', '135 694 235 714', '1250', `/TU (${blank})`),
      text('total', '50 100 200 120', '40', `/TU (${blank})`),
    ]));
    assert.equal(received, `${HEAD}Rent: 1250\ntotal: 40`);
  }
});

test('a field behind another field on its line keeps its own description, not the text before them both', async () => {
  const content = TITLE + write(50, 700, 'Rent:');
  for (const [rent, line] of [[' ', 'Rent:'], ['100', 'Rent:\nRent: 100']]) {
    const { text: received } = await sent(form(content, [
      text('rent', '90 694 130 714', rent, '/TU (Rent)'), text('tax', '135 694 235 714', '1250', '/TU (Tax)'),
    ]));
    assert.equal(received, `${HEAD}${line}\nTax: 1250`);
  }
});

test('the choice of a radio group, saved on the group, reaches the model', async () => {
  const group = '<< /FT /Btn /Ff 32768 /T (travel) /V /Car /Kids [6 0 R 7 0 R] >>';
  const button = (option: string, place: string, state: string) =>
    `<< /Type /Annot /Subtype /Widget /Parent 8 0 R /Rect [${place}] /AS /${state} `
    + `/AP << /N << /${option} 5 0 R /Off 5 0 R >> >> >>`;
  const buttons = [button('Train', '50 698 64 712', 'Off'), button('Car', '150 698 164 712', 'Car')];
  const labels = write(70, 700, 'By train') + write(170, 700, 'By car');
  const { text: received } = await sent(form(TITLE + labels, buttons, '', [group]));
  assert.equal(received, `${HEAD}[ ] By train [x] By car`);
  // Without a text beside them, the buttons of a group share its name, so each one says its choice.
  const { text: unlabelled } = await sent(form(TITLE, buttons, '', [group]));
  assert.equal(unlabelled, `${HEAD}travel: [ ] Train\ntravel: [x] Car`);
});

test('the sign of an amount does not take the value of the next box', async () => {
  const content = TITLE + write(50, 700, 'State tax') + write(200, 700, 'State number')
    + write(50, 680, '$') + write(50, 660, '$');
  const { text: received } = await sent(form(content, [
    text('f1', '60 678 190 692', '900.00'), text('f2', '60 658 190 672', ''),
    text('f3', '200 678 330 692', 'CA 1234567'), text('f4', '200 658 330 672', ''),
  ]));
  assert.equal(received, `${HEAD}State tax State number\n$ 900.00\n$\nf3: CA 1234567`);
});

test('fields that share a description are told apart by their names', async () => {
  const format = '/TU (Format mm/dd/yyyy)';
  const { text: received } = await sent(form(TITLE, [
    text('Date_Received', '50 600 200 620', '12/01/2026', format),
    text('Place_Served_Date', '50 500 200 520', '12/09/2026', format),
  ]));
  const [first, second] = ['Format mm/dd/yyyy (Date_Received)', 'Format mm/dd/yyyy (Place_Served_Date)'];
  assert.equal(received, `${HEAD}${first}: 12/01/2026\n${second}: 12/09/2026`);
});
