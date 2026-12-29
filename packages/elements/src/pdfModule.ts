// The Web Components' pdf.js: the copy published beside their script (pdfEntry.ts), loaded the first time a
// PDF is read for a model that does not read PDFs, in place of the module of the same name in core.

import { besideElements } from './besideElements.ts';

export async function loadPdfJs(): Promise<typeof import('pdfjs-dist')> {
  return import(besideElements('aiconnect-pdf.js')) as Promise<typeof import('pdfjs-dist')>;
}

// The files pdf.js asks for by their `kind`, from the script that holds them beside the Web Components script.
export async function loadPdfData(kind: string): Promise<Record<string, string>> {
  const script = { cMapUrl: 'aiconnect-pdf-character-maps.js', wasmUrl: 'aiconnect-pdf-decoders.js' }[kind];
  return script ? (await import(besideElements(script)) as { default: Record<string, string> }).default : {};
}
