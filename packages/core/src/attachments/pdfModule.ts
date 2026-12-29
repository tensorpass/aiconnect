// pdf.js for the page, loaded the first time a PDF is read for a model that does not read PDFs. Its worker
// module comes with it and registers itself, so pdf.js reads the PDF in the page and fetches no worker
// script from an address. The Web Components build puts its own copy of pdf.js, a script beside its own, in
// this module's place.
//
// It is pdf.js's legacy build, the one Mozilla makes for older browsers. The modern build calls
// `Map.prototype.getOrInsertComputed`, which Safari has since 26.2, Firefox since 144 and Chrome since 145, as it lists
// a page's drawing operations, which this SDK reads for each page with little text. In Chrome 139 it opens no PDF.

export async function loadPdfJs(): Promise<typeof import('pdfjs-dist')> {
  const [pdfjs] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs'),
  ]);
  return pdfjs;
}

// The files pdf.js asks for by their `kind`, in base64 by their names, loaded when a PDF first needs one of them. The
// build writes both modules (pdfData.mjs).
export async function loadPdfData(kind: string): Promise<Record<string, string>> {
  if (kind === 'cMapUrl') {
    return (await import('./pdfData/characterMaps.js')).default;
  }
  return kind === 'wasmUrl' ? (await import('./pdfData/decoders.js')).default : {};
}
