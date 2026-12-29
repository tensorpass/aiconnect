// The files pdf.js needs to read a fax scan, or a Chinese PDF that does not hold its font, as the build writes them.
// pdf.js reads PDFs written here, in its build for Node.js; the drawing of a page needs a browser, so a stand-in takes
// its place, which decodes the page's images and draws nothing.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, before, test } from 'node:test';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { decodeBase64Text } from '../chatContent.ts';

type PdfSource = Parameters<typeof pdfjs.getDocument>[0] & object;

const decoded: unknown[] = [];
let hasDecoders = true;

async function loadPdfJs() {
  return { OPS: pdfjs.OPS, getDocument: (source: PdfSource) => {
    const loading = pdfjs.getDocument({ ...source, verbosity: 0 });
    const promise = loading.promise.then((pdf) => ({ numPages: pdf.numPages, getPage: async (number: number) => {
      const page = await pdf.getPage(number);
      const render = () => ({ promise: page.getOperatorList().then(async ({ fnArray, argsArray }) => {
        for (const [index, operation] of fnArray.entries()) {
          if (operation === pdfjs.OPS.paintImageXObject) {
            decoded.push(await new Promise((resolve) => page.objs.get(argsArray[index][0], resolve)));
          }
        }
      }) });
      return Object.assign(page, { render });
    } }));
    return { promise, destroy: () => loading.destroy() };
  } };
}

async function loadPdfData(kind: string) {
  const name = kind === 'cMapUrl' ? 'characterMaps' : 'decoders';
  return hasDecoders ? (await import(`../../dist/attachments/pdfData/${name}.js`)).default : {};
}
Object.assign(globalThis, { pdfDataTest: { loadPdfJs, loadPdfData } });

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith('/pdfPrep.ts') && specifier === './pdfModule.ts') {
      const module = 'export const { loadPdfJs, loadPdfData } = globalThis.pdfDataTest;';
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

class PageFileReader {
  result = '';
  onload: () => void = () => undefined;
  readAsDataURL(blob: Blob) {
    void blob.arrayBuffer().then((bytes) => {
      this.result = `data:${blob.type};base64,${Buffer.from(bytes).toString('base64')}`;
      this.onload();
    });
  }
}

before(() => Object.assign(globalThis, { document: { createElement: () => canvas }, FileReader: PageFileReader }));
after(() => ['document', 'FileReader', 'pdfDataTest'].forEach((name) => Reflect.deleteProperty(globalThis, name)));

const stream = (entries: string, content: string) =>
  `<< ${entries} /Length ${content.length} >> stream\n${content}\nendstream`;

// A PDF of one page of 600 by 800 points with `content`, which finds the object 5 as /Image and as /Font, and the
// object 6 as /Logo.
function pdf(content: string, ...objects: string[]): File {
  const body = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 4 0 R '
      + '/Resources << /XObject << /Image 5 0 R /Logo 6 0 R >> /Font << /Font 5 0 R >> >> >>',
    stream('', content),
    ...objects,
  ].map((object, index) => `${index + 1} 0 obj ${object} endobj\n`).join('');
  return new File([`%PDF-1.7\n${body}trailer << /Root 1 0 R /Size ${objects.length + 5} >>\n%%EOF\n`], 'invoice.pdf');
}

async function sent(file: File) {
  decoded.length = 0;
  const attachment = await prepareAttachment(file, 'pdf', 'application/pdf');
  const { parts, unread } = await partsForModel([attachment], { image: true, pdf: false });
  const texts = parts.flatMap((part) => (part.type === 'file' ? [decodeBase64Text(part.url.split(',')[1])] : []));
  return { text: texts.join(), images: parts.filter(({ type }) => type === 'image').length, unread };
}

// A white square of 32 pixels with a black one of 16 in its middle, as a fax (CCITT group 4) holds it.
const faxImage = (kind = '/ColorSpace /DeviceGray') => stream(
  `/Type /XObject /Subtype /Image /Width 32 /Height 32 ${kind} /BitsPerComponent 1 `
    + '/Filter [/ASCIIHexDecode /CCITTFaxDecode] /DecodeParms [null << /K -1 /Columns 32 /Rows 32 /BlackIs1 true >>]',
  '26a0d5fffc8b57ffffffffffffffe3fffc004004>',
);
const faxed = (content: string, kind?: string) => pdf(content, faxImage(kind));
const fax = faxed('600 0 0 800 0 0 cm /Image Do');

test('a scan pdf.js has no decoder for counts as unread, where the model received a white page', async () => {
  hasDecoders = false;
  assert.deepEqual(await sent(fax), { text: '', images: 0, unread: 1 });
  hasDecoders = true;
});

// pdf.js leaves no trace of a mask it could not decode, so once a decoder is missing no scan of the PDF is sent.
test('a scan counts as unread without the decoder of a small image on it, which may have been a mask', async () => {
  hasDecoders = false;
  const scan = 'q 600 0 0 800 0 0 cm BI /W 1 /H 1 /CS /G /BPC 8 ID ~ EI Q';
  assert.deepEqual(await sent(faxed(`${scan} 100 0 0 50 20 700 cm /Image Do`)), { text: '', images: 0, unread: 1 });
  hasDecoders = true;
});

test('a letter with a fax logo goes as its text without the decoder, and no page counts as unread', async () => {
  hasDecoders = false;
  const words = 'Dear customer, your order 7 left our store today.';
  const letter = pdf(
    `q 60 0 0 30 40 740 cm /Logo Do Q BT /Font 12 Tf 40 700 Td (${words}) Tj ET`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', faxImage('/ImageMask true'),
  );
  assert.deepEqual(await sent(letter), { text: `[Page 1]\n${words}`, images: 0, unread: 0 });
  hasDecoders = true;
});

// Stands before the first test that decodes a fax, since pdf.js keeps a decoder it once loaded.
test('a fax mask still counts as unread without the decoder after a PDF that did not open', async () => {
  const broken = new File(['%PDF-1.7\nnot a PDF'], 'broken.pdf');
  hasDecoders = false;
  await assert.rejects(sent(broken), { name: 'InvalidPDFException' });
  const mask = faxed('600 0 0 800 0 0 cm /Image Do', '/ImageMask true');
  assert.deepEqual(await sent(mask), { text: '', images: 0, unread: 1 });
  hasDecoders = true;
});

test('a scan whose text is a fax mask counts as unread without the decoder, alone or over an image', async () => {
  const mask = (content: string) => faxed(content, '/ImageMask true');
  const paper = '600 0 0 800 0 0 cm BI /W 1 /H 1 /CS /G /BPC 8 ID ~ EI /Image Do';
  hasDecoders = false;
  assert.deepEqual(await sent(mask('600 0 0 800 0 0 cm /Image Do')), { text: '', images: 0, unread: 1 });
  assert.deepEqual(await sent(mask(paper)), { text: '', images: 0, unread: 1 });
  hasDecoders = true;
  assert.deepEqual(await sent(mask(paper)), { text: '', images: 1, unread: 0 });
});

test('a scan a fax machine or an office scanner wrote is decoded', async () => {
  assert.deepEqual(await sent(fax), { text: '', images: 1, unread: 0 });
  assert.equal(decoded.length, 1);
  assert.ok(decoded[0], 'the image of the page is decoded');
});

test('a Chinese PDF that names its font without holding it is read as its text', async () => {
  const line = '发票号码：2026-0417 合计：804.50 元';
  const codes = Buffer.from(line, 'utf16le').swap16().toString('hex');
  const chinese = pdf(
    `BT /Font 16 Tf 60 700 Td <${codes}> Tj ET`,
    '<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [6 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /DW 1000 /FontDescriptor 7 0 R '
      + '/CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 0 >> >>',
    '<< /Type /FontDescriptor /FontName /STSong-Light /Flags 6 /FontBBox [-25 -254 1000 880] /ItalicAngle 0 '
      + '/Ascent 752 /Descent -271 /CapHeight 737 /StemV 58 >>',
  );
  assert.deepEqual(await sent(chinese), { text: `[Page 1]\n${line}`, images: 0, unread: 0 });
});
