// The reading of a PDF for a model that does not read PDFs, with pdf.js stood in for by a loading task as its
// `getDocument` returns one: a PDF it cannot open, such as one locked by a password or a damaged one, rejects the
// task's promise, and the task keeps the PDF until it is destroyed, which pdf.js's `getData` relies on for that case.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

interface LoadingTask {
  destroyed: boolean;
}
const tasks: LoadingTask[] = [];
Object.assign(globalThis, { pdfPrepTestTasks: tasks });

const pdfJsStandIn = `
export async function loadPdfJs() {
  return {
    getDocument() {
      const task = {
        destroyed: false,
        get promise() {
          return Promise.reject(new Error('No password given'));
        },
        async destroy() {
          task.destroyed = true;
        },
      };
      globalThis.pdfPrepTestTasks.push(task);
      return task;
    },
  };
}
`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith('/pdfPrep.ts') && specifier === './pdfModule.ts') {
      return { url: `data:text/javascript,${encodeURIComponent(pdfJsStandIn)}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { readPdf } = await import('./pdfPrep.ts');

test('a PDF pdf.js cannot open, such as one locked by a password, has its loading task destroyed', async () => {
  await assert.rejects(readPdf(new Blob(['%PDF-1.7\n']), 'statement.pdf', true), /No password given/);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].destroyed, true);
});
