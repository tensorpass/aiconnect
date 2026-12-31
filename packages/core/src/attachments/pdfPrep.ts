// A PDF for a model that does not read PDFs: pdf.js reads it in the page, its text and the values saved in its form
// fields go as a text file under the PDF's name, and each page without text, such as a scan, goes as an image when the
// model reads images, as does a scan with a line of text over it. pdf.js loads only when such a PDF is sent, or an
// encrypted one is attached (pdfModule.ts).

import { encodeBase64Text } from '../chatContent.ts';
import type { ContentPart, ImagePart } from '../types.ts';
import { blobDataUrl, encodedImage, IMAGE_LONG_SIDE, UnreadableFileError } from './imagePrep.ts';
import { loadPdfData, loadPdfJs } from './pdfModule.ts';

// The pages read from one PDF, and the scanned pages sent as images.
const MAX_PAGES = 200;
const MAX_SCANNED_PAGES = 20;

// A page holding fewer characters than this is read as a scan.
const SCAN_TEXT_LENGTH = 16;

// A page holding fewer characters than this, most of it covered by an image, is a scan with a text over it: the
// header a court stamps on a filing, a number per page, the mark of a scanning app.
const STAMP_TEXT_LENGTH = 300;

const IMAGE_OPERATIONS = ['paintImageXObject', 'paintInlineImageXObject', 'paintImageMaskXObject'] as const;

type PdfLoading = ReturnType<typeof import('pdfjs-dist').getDocument>;
type PdfDocument = Awaited<PdfLoading['promise']>;
type PdfPage = Awaited<ReturnType<PdfDocument['getPage']>>;

// Gives pdf.js the decoders of fax, JBIG2 and JPEG 2000 images and the character maps of fonts a PDF does not hold.
// Without them it draws such a scan, or such a Chinese or Japanese page, as a white page. A font it finds no file for
// is drawn with one of the system's. A decoder that cannot run, as where a Content-Security-Policy refuses
// WebAssembly, is noted in `missingDecoders`.
const pdfData = (missingDecoders: Set<string>) => class {
  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    try {
      const data = (await loadPdfData(kind))[filename];
      if (!data) {
        throw new Error(`No ${filename} for pdf.js.`);
      }
      const bytes = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
      if (kind === 'wasmUrl') {
        await WebAssembly.compile(bytes);
      }
      return bytes;
    } catch (error) {
      if (kind === 'wasmUrl') {
        missingDecoders.add(filename);
      }
      throw error;
    }
  }
};

async function loadPdf(file: Blob, missingDecoders: Set<string>): Promise<PdfLoading> {
  const [pdfjs, bytes] = await Promise.all([loadPdfJs(), file.arrayBuffer()]);
  return pdfjs.getDocument({ data: new Uint8Array(bytes), BinaryDataFactory: pdfData(missingDecoders) });
}

// An encrypted PDF names its encryption in clear, whether it needs a password or opens without one and only limits
// what its reader may do, such as print.
const ENCRYPTION_KEY = '/Encrypt';

// Refuses a PDF that needs a password, which no model could read. pdf.js, which tells it from an encrypted PDF that
// opens without one, loads for an encrypted PDF alone. Any other failure leaves the file to the question it is sent
// with, as for a PDF that is not encrypted.
export async function refuseLockedPdf(file: File): Promise<void> {
  if (!new TextDecoder('latin1').decode(await file.arrayBuffer()).includes(ENCRYPTION_KEY)) {
    return;
  }
  const loading = await loadPdf(file, new Set()).catch(() => null);
  try {
    await loading?.promise;
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw Object.assign(new UnreadableFileError(file.name), { cause: error });
    }
  } finally {
    await loading?.destroy();
  }
}

async function pageText(page: PdfPage): Promise<string> {
  const content = await page.getTextContent();
  return content.items
    .map((item) => ('str' in item ? `${item.str}${item.hasEOL ? '\n' : ''}` : ''))
    .join('')
    .trim();
}

// The part of a form field's widget, as pdf.js reads it, that holds the value saved in the form.
interface FieldWidget {
  fieldType?: string;
  fieldName?: string;
  alternativeText?: string;
  fieldValue?: unknown;
  hidden?: boolean;
  checkBox?: boolean;
  radioButton?: boolean;
  exportValue?: unknown;
  buttonValue?: unknown;
}

// The value saved in a field: the text of a text field, the chosen options of a list joined by commas, and the export
// value of a checked box or of the chosen radio button. None for an empty field, a box or a radio button left
// unchosen, a push button and a signature.
function filledValue(field: FieldWidget): string | undefined {
  if (field.fieldType === 'Tx' || field.fieldType === 'Ch') {
    const values = [field.fieldValue].flat().flatMap((value) => (typeof value === 'string' ? [value.trim()] : []));
    return values.filter(Boolean).join(', ') || undefined;
  }
  const chosen = field.checkBox ? field.exportValue : field.buttonValue;
  const isChosen = (field.checkBox || field.radioButton) && typeof chosen === 'string' && field.fieldValue === chosen;
  return isChosen ? chosen : undefined;
}

// The values saved in the page's form fields, which pdf.js keeps out of the page's text: one line per filled field,
// under the field's description or else its name. A value is never placed beside a caption of the page, which may
// belong to another field.
async function formFields(page: PdfPage): Promise<string> {
  const fields: FieldWidget[] = await page.getAnnotations();
  return fields.flatMap((field) => {
    const value = field.hidden ? undefined : filledValue(field);
    return value === undefined ? [] : [`${field.alternativeText || field.fieldName}: ${value}`];
  }).join('\n');
}

// Whether images cover half of the page or more. An image fills the unit square of the space it is painted in, so the
// area it covers is the product of the scales of the transforms around it.
async function isMostlyImage(page: PdfPage): Promise<boolean> {
  const { OPS } = await loadPdfJs();
  const { fnArray, argsArray } = await page.getOperatorList();
  const areaScale = ([a, b, c, d]: number[]) => Math.abs(a * d - b * c);
  const saved: number[] = [];
  let scale = 1;
  let covered = 0;
  for (const [index, operation] of fnArray.entries()) {
    const args = argsArray[index];
    if (operation === OPS.save) {
      saved.push(scale);
    } else if (operation === OPS.paintFormXObjectBegin) {
      saved.push(scale);
      scale *= args[0] ? areaScale(args[0]) : 1;
    } else if (operation === OPS.restore || operation === OPS.paintFormXObjectEnd) {
      scale = saved.pop() ?? 1;
    } else if (operation === OPS.transform) {
      scale *= areaScale(args);
    } else if (IMAGE_OPERATIONS.some((name) => operation === OPS[name])) {
      covered += scale;
    }
  }
  const [left, bottom, right, top] = page.view;
  return covered >= ((right - left) * (top - bottom)) / 2;
}

async function drawnPage(page: PdfPage, scale: number): Promise<ImagePart> {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport, background: '#fff' }).promise;
  return { type: 'image', url: await blobDataUrl(await encodedImage(canvas, canvas.width, canvas.height)) };
}

// The page drawn with its long side at IMAGE_LONG_SIDE. A PDF measures its pages in points, 72 to an inch, whatever
// the scan inside holds, so a page is scaled up as well as down: at one pixel per point an A4 page would reach the
// model at 595 by 842 pixels, too few to read its small print. A page that takes more than its `room` is drawn again
// with fewer pixels, and never with fewer than one per point.
async function pageImage(page: PdfPage, room: number): Promise<ImagePart> {
  const { width, height } = page.getViewport({ scale: 1 });
  const fullScale = IMAGE_LONG_SIDE / Math.max(width, height);
  const image = await drawnPage(page, fullScale);
  if (image.url.length <= room) {
    return image;
  }
  // The size of an encoded image follows its count of pixels, the square of its scale.
  const fittingScale = fullScale * Math.sqrt(Math.max(0, room) / image.url.length);
  return drawnPage(page, Math.max(fittingScale, Math.min(1, fullScale)));
}

// The images of the pages `numbers`, within `scansLength` characters together. Each page still to draw keeps an equal
// share of what is left, so the last ones are not left out.
async function scanImages(pdf: PdfDocument, numbers: number[], scansLength: number): Promise<ImagePart[]> {
  const images: ImagePart[] = [];
  let left = scansLength;
  for (const [index, number] of numbers.entries()) {
    const page = await pdf.getPage(number);
    const image = await pageImage(page, left / (numbers.length - index));
    left -= image.url.length;
    images.push(image);
    page.cleanup();
  }
  return images;
}

export interface ReadPdf {
  parts: ContentPart[];
  // Pages the model will not see: scans for a model without images, scans that could not be decoded, and pages past the
  // limits.
  unread: number;
}

// `scansLength` is the count of characters the images of the scanned pages may take together.
export async function readPdf(
  file: Blob, name: string, readsImages: boolean, scansLength: number,
): Promise<ReadPdf> {
  const missingDecoders = new Set<string>();
  const loading = await loadPdf(file, missingDecoders);
  const texts: string[] = [];
  const scans: number[] = [];
  const stampedScans: number[] = [];
  const images: ContentPart[] = [];
  let unread: number;
  try {
    // Inside the `try`, since pdf.js asks a PDF left open, such as one with a password, for the decoders of later PDFs,
    // whose `missingDecoders` would stay empty.
    const pdf = await loading.promise;
    unread = Math.max(0, pdf.numPages - MAX_PAGES);
    for (let number = 1; number <= Math.min(pdf.numPages, MAX_PAGES); number += 1) {
      const page = await pdf.getPage(number);
      const text = await pageText(page);
      const fields = await formFields(page);
      // The values of a form go with the page's text. Whether the page is a scan is read from its own text alone, so
      // a scanned form that was filled in still goes as its image as well.
      const hasText = text.length >= SCAN_TEXT_LENGTH;
      if (hasText || fields) {
        texts.push(`[Page ${number}]\n${[text, fields].filter(Boolean).join('\n')}`);
      }
      if (!hasText) {
        scans.push(number);
      } else if (text.length < STAMP_TEXT_LENGTH && (await isMostlyImage(page))) {
        stampedScans.push(number);
      }
      page.cleanup();
    }
    // A page without text reaches the model by its image alone, so it takes its place before a page whose text goes.
    const drawn = readsImages ? [...scans, ...stampedScans].slice(0, MAX_SCANNED_PAGES).sort((a, b) => a - b) : [];
    const sent = await scanImages(pdf, drawn, scansLength);
    // pdf.js draws an image it has no decoder for as white, or leaves it out with no trace when it is a mask, such as
    // the text of a colour scan. Once it missed a decoder in this PDF, as where a Content-Security-Policy refuses
    // WebAssembly, any scan of it may have gone white, so none is sent and each counts as unread.
    const isDecoded = missingDecoders.size === 0;
    images.push(...(isDecoded ? sent : []));
    unread += scans.length + stampedScans.length - (isDecoded ? drawn.length : 0);
  } finally {
    await loading.destroy();
  }
  const text: ContentPart[] = texts.length
    ? [{ type: 'file', name, url: `data:text/plain;base64,${encodeBase64Text(texts.join('\n\n'))}` }]
    : [];
  return { parts: [...text, ...images], unread };
}
