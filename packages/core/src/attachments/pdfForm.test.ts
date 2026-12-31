// A PDF form filled in Acrobat or in a browser, read for a model that does not read PDFs: the values saved in its
// fields go with the page's text, each under its own field's description or name.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeBase64Text } from '../chatContent.ts';
import { readPdf } from './pdfPrep.ts';

// Every browser has DOMMatrix, which pdf.js reads as it loads, and Node has none.
Object.assign(globalThis, { DOMMatrix: class {} });

const CAPTIONS = 'BT /F1 14 Tf 40 740 Td (Expense reimbursement request) Tj 0 -40 Td (Total amount \\(USD\\):) Tj '
  + '0 -30 Td (Employee:) Tj 0 -30 Td (Approved) Tj 0 -30 Td (Paid by:) Tj ET';

// The look of a box or a radio button, which pdf.js needs to know the value each one stands for.
const looks = (on: string) => `/AP << /N << /${on} 12 0 R /Off 12 0 R >> >>`;

// A PDF of one page drawn by `content`, with Helvetica as /F1 and the objects from 6 on, of which `fields` are the
// fields of its form and `widgets` the fields drawn on the page.
function formPdf(content: string, fields: number[], widgets: number[], ...objects: string[]): Blob {
  const refs = (numbers: number[]) => numbers.map((number) => `${number} 0 R`).join(' ');
  const all = [
    `<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [${refs(fields)}] >> >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R '
      + `/Annots [${refs(widgets)}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >> stream\n${content}\nendstream`,
    ...objects,
  ];
  const body = all.map((object, index) => `${index + 1} 0 obj ${object} endobj\n`).join('');
  return new Blob([`%PDF-1.7\n${body}trailer << /Root 1 0 R /Size ${all.length + 1} >>\n%%EOF\n`]);
}

// An expense claim as Acrobat saves it once filled: the total in a field described as "Total amount in USD", the
// employee's name in a field with no description, a box the manager ticks, and the way it was paid as one of two radio
// buttons.
function expenseClaim(total: string, approved: boolean, paidBy: 'Card' | 'Transfer'): Blob {
  const box = approved ? '/Yes' : '/Off';
  const radio = (on: string, rect: string) => (
    `<< /Type /Annot /Subtype /Widget /Parent 9 0 R /AS /${on === paidBy ? on : 'Off'} ${looks(on)} /Rect [${rect}] >>`
  );
  return formPdf(
    CAPTIONS, [6, 7, 8, 9], [6, 7, 8, 10, 11],
    `<< /Type /Annot /Subtype /Widget /FT /Tx /T (total) /TU (Total amount in USD) /V (${total}) `
      + '/Rect [200 692 400 712] >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (employee) /V (Dana Levi) /Rect [200 662 400 682] >>',
    `<< /Type /Annot /Subtype /Widget /FT /Btn /T (approved) /TU (Approved by manager) /V ${box} /AS ${box} `
      + `${looks('Yes')} /Rect [200 632 214 646] >>`,
    `<< /FT /Btn /Ff 49152 /T (payment) /V /${paidBy} /Kids [10 0 R 11 0 R] >>`,
    radio('Card', '200 602 214 616'),
    radio('Transfer', '260 602 274 616'),
    '<< /Type /XObject /Subtype /Form /BBox [0 0 14 14] /Length 0 >> stream\n\nendstream',
  );
}

// What a model that reads no images gets of a PDF: its text and the count of pages it does not see.
async function sent(file: Blob) {
  const { parts, unread } = await readPdf(file, 'claim.pdf', false, 0);
  const text = parts.map((part) => (part.type === 'file' ? decodeBase64Text(part.url.split(',')[1]) : '')).join();
  return { text, unread };
}

test('two claims that differ only in the values saved in their fields reach the model as two texts', async () => {
  const page = '[Page 1]\nExpense reimbursement request\nTotal amount (USD):\nEmployee:\nApproved\nPaid by:';
  assert.deepEqual(await sent(expenseClaim('1250', true, 'Card')), {
    text: `${page}\nTotal amount in USD: 1250\nemployee: Dana Levi\nApproved by manager: Yes\npayment: Card`, unread: 0,
  });
  assert.deepEqual(await sent(expenseClaim('9800', false, 'Transfer')), {
    text: `${page}\nTotal amount in USD: 9800\nemployee: Dana Levi\npayment: Transfer`, unread: 0,
  });
});

// The page is read as a scan by its own text, which a model that reads images receives as an image.
test('a scanned form that was filled in stays a scan, and the values of its fields go as text', async () => {
  const notes = 'Taxi from the airport to the client office and back, with the receipt attached. '.repeat(4).trim();
  const scan = 'q 612 0 0 792 0 0 cm BI /W 1 /H 1 /CS /G /BPC 8 ID ~ EI Q';
  const form = formPdf(
    scan, [6], [6], `<< /Type /Annot /Subtype /Widget /FT /Tx /T (notes) /V (${notes}) /Rect [40 40 572 200] >>`,
  );
  assert.deepEqual(await sent(form), { text: `[Page 1]\nnotes: ${notes}`, unread: 1 });
});
