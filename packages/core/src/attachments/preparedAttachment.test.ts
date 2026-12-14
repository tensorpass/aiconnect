import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { UnreadableFileError } from './imagePrep.ts';
import { prepareAttachment } from './preparedAttachment.ts';

// FileReader as the File API defines readAsDataURL: the blob's type, or application/octet-stream without one.
class SpecFileReader {
  result: string | null = null;
  error: Error | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readAsDataURL(blob: Blob) {
    void blob.arrayBuffer().then((bytes) => {
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(bytes).toString('base64')}`;
      this.onload?.();
    });
  }
}

const scope = globalThis as { FileReader?: unknown };
before(() => {
  scope.FileReader = SpecFileReader;
});
after(() => {
  delete scope.FileReader;
});

const PDF = '%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n';

test('a PDF the browser left untyped goes to the model typed as a PDF', async () => {
  for (const type of ['', 'application/octet-stream']) {
    const file = new File([PDF], 'menu.pdf', { type });
    const prepared = await prepareAttachment(file, 'pdf', 'application/pdf');
    assert.equal(prepared.part.type, 'file');
    assert.ok(prepared.part.url.startsWith('data:application/pdf;base64,'), type);
    assert.equal(Buffer.from(prepared.part.url.split(',')[1], 'base64').toString('latin1'), PDF);
    assert.equal(prepared.source, file);
  }
});

test('a file named .pdf without the PDF signature in its first kilobyte is refused as unreadable', async () => {
  const pages = [
    ['<!doctype html><title>Invoice</title>', ''],
    ['<!doctype html><title>Invoice</title>', 'application/pdf'],
    [`${' '.repeat(1024)}${PDF}`, ''],
  ];
  for (const [content, type] of pages) {
    const file = new File([content], 'invoice.pdf', { type });
    await assert.rejects(prepareAttachment(file, 'pdf', 'application/pdf'), UnreadableFileError);
  }
  const late = new File([`${' '.repeat(1019)}${PDF}`], 'invoice.pdf', { type: '' });
  assert.ok((await prepareAttachment(late, 'pdf', 'application/pdf')).part.url.startsWith('data:application/pdf'));
});

test('a text file that opens with a UTF-16 byte order mark reaches the model as its text', async () => {
  const text = 'Ürün\tFiyat\r\nIşık\t₺120\r\n';
  const littleEndian = Buffer.from(`\uFEFF${text}`, 'utf16le');
  const bigEndian = Buffer.from(littleEndian).swap16();
  for (const bytes of [littleEndian, bigEndian, Buffer.from(`\uFEFF${text}`), Buffer.from(text)]) {
    const file = new File([new Uint8Array(bytes)], 'prices.txt', { type: 'text/plain' });
    const { part } = await prepareAttachment(file, 'text', 'text/plain');
    assert.equal(Buffer.from(part.url.split(',')[1], 'base64').toString('utf8'), text);
  }
});
