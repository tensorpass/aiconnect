// A PDF read in a browser that lacks the newest functions of JavaScript, as Safari before 26.2, Firefox before 144 and
// Chrome before 145 do.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeBase64Text } from '../chatContent.ts';
import { readPdf } from './pdfPrep.ts';

const PDF_TEXT = 'The reading club meets on Wednesday.';

function clubPdf(): Blob {
  const stream = `BT /F1 12 Tf 40 700 Td (${PDF_TEXT}) Tj ET\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let body = '%PDF-1.4\n';
  const entries = ['0000000000 65535 f '];
  for (const [index, object] of objects.entries()) {
    entries.push(`${String(body.length).padStart(10, '0')} 00000 n `);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const table = `xref\n0 ${entries.length}\n${entries.join('\n')}\n`;
  const trailer = `trailer\n<< /Size ${entries.length} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`;
  return new Blob([body + table + trailer]);
}

test('a PDF is read in a browser without Map.prototype.getOrInsertComputed', async () => {
  for (const [owner, name] of [
    [Map.prototype, 'getOrInsertComputed'], [WeakMap.prototype, 'getOrInsertComputed'], [Math, 'sumPrecise'],
  ] as const) {
    Reflect.deleteProperty(owner, name);
  }
  // Every browser has DOMMatrix, which pdf.js reads as it loads, and Node has none.
  Object.assign(globalThis, { DOMMatrix: class {} });
  const { parts } = await readPdf(clubPdf(), 'club.pdf', false, 0);
  assert.equal(parts.length, 1);
  const [part] = parts;
  assert.ok(part.type === 'file' && decodeBase64Text(part.url.split(',')[1]).includes(PDF_TEXT));
});
