// The pdf.js script published beside the Web Components script, with its worker module, which registers
// itself so pdf.js reads a PDF in the page. Its legacy build reads a PDF in the browsers before Safari 26.2, Firefox
// 144 and Chrome 145 too (core's attachments/pdfModule.ts).

import 'pdfjs-dist/legacy/build/pdf.worker.min.mjs';

export * from 'pdfjs-dist/legacy/build/pdf.mjs';
