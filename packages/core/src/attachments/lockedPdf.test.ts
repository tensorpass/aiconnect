// An encrypted PDF as the visitor attaches it: refused when it needs a password, kept when it opens without one. pdf.js
// reads PDFs written here, in its build for Node.js.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, before, beforeEach, test } from 'node:test';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { UnreadableFileError } from './imagePrep.ts';

// The PDFs pdf.js opened and closed, and whether it loads at all.
const reader = { opened: 0, closed: 0, loads: true };
async function loadPdfJs() {
  if (!reader.loads) {
    throw new Error('pdf.js did not load');
  }
  return { getDocument: (source: { data: Uint8Array }) => {
    reader.opened += 1;
    const loading = pdfjs.getDocument({ ...source, verbosity: 0 });
    return { promise: loading.promise, destroy: () => { reader.closed += 1; return loading.destroy(); } };
  } };
}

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

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith('/pdfPrep.ts') && specifier === './pdfModule.ts') {
      const module = 'export const { loadPdfJs, loadPdfData } = globalThis.lockedPdfTest;';
      return { url: `data:text/javascript,${encodeURIComponent(module)}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
Object.assign(globalThis, { lockedPdfTest: { loadPdfJs } });
const { prepareAttachment } = await import('./preparedAttachment.ts');

before(() => Object.assign(globalThis, { FileReader: PageFileReader }));
after(() => ['FileReader', 'lockedPdfTest'].forEach((name) => Reflect.deleteProperty(globalThis, name)));
beforeEach(() => Object.assign(reader, { opened: 0, closed: 0, loads: true }));

// A PDF of one blank page, with the given entries in its trailer.
function pdf(name: string, trailer = ''): File {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>',
  ];
  let body = '%PDF-1.4\n';
  const entries = ['0000000000 65535 f '];
  for (const [index, object] of objects.entries()) {
    entries.push(`${String(body.length).padStart(10, '0')} 00000 n `);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const end = `trailer\n<< /Size 4 /Root 1 0 R ${trailer} >>\nstartxref\n${body.length}\n%%EOF\n`;
  return new File([body, `xref\n0 4\n${entries.join('\n')}\n`, end], name, { type: 'application/pdf' });
}

// The trailer of a PDF encrypted by the first method of the PDF specification. `check` is what a reader compares the
// password it is given with: the one below is that of the empty password, and any other makes the PDF need one.
const EMPTY_PASSWORD = 'a96a307e3824f525b01ae99b0fc80dcc95e70808830c093dba826a7492ea1c55';
const encryption = (check: string) => `/ID [<30313233343536373839616263646566> <00>] /Encrypt`
  + ` << /Filter /Standard /V 1 /R 2 /P -4 /O <${'4f'.repeat(32)}> /U <${check}> >>`;

const prepared = (file: File) => prepareAttachment(file, 'pdf', 'application/pdf');

test('a PDF that needs a password is refused as unreadable, and pdf.js closes it', async () => {
  await assert.rejects(prepared(pdf('locked.pdf', encryption('00'.repeat(32)))), (error: Error) => {
    assert.ok(error instanceof UnreadableFileError);
    assert.equal(error.message, 'The browser could not read locked.pdf');
    assert.equal((error.cause as Error).name, 'PasswordException');
    return true;
  });
  assert.deepEqual(reader, { opened: 1, closed: 1, loads: true });
});

test('an encrypted PDF that opens without a password is kept whole, and pdf.js closes it', async () => {
  const file = pdf('printing-off.pdf', encryption(EMPTY_PASSWORD));
  const { part, source } = await prepared(file);
  assert.equal(part.url, `data:application/pdf;base64,${Buffer.from(await file.arrayBuffer()).toString('base64')}`);
  assert.equal(source, file);
  assert.deepEqual(reader, { opened: 1, closed: 1, loads: true });
});

test('a PDF that is not encrypted is kept without loading pdf.js', async () => {
  assert.equal((await prepared(pdf('menu.pdf'))).name, 'menu.pdf');
  assert.equal(reader.opened, 0);
});

test('an encrypted PDF is kept when pdf.js finds it damaged or does not load', async () => {
  const damaged = new File(['%PDF-1.4 /Encrypt cut short'], 'damaged.pdf');
  assert.equal((await prepared(damaged)).name, 'damaged.pdf');
  assert.deepEqual(reader, { opened: 1, closed: 1, loads: true });
  reader.loads = false;
  assert.equal((await prepared(pdf('locked.pdf', encryption('00'.repeat(32))))).name, 'locked.pdf');
});
