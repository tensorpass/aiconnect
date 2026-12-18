// What a site lets its visitors attach to a question, and the checks a file meets: before the page reads it,
// its kind (an image, a PDF or a text file), the types the site accepts, the count of the question's files
// and the size the page agrees to read; once read, the size the question's files take on the way to the
// model, where an image counts as the page drew it again, often a tenth of the photo it came from.

import { isTextFile, PDF_TYPE } from '../chatContent.ts';

export interface AttachmentPolicy {
  // Images, on by default.
  images?: boolean;
  // PDFs and text files (plain text, Markdown, CSV, JSON), on by default.
  files?: boolean;
  // Dictation into the question field, on by default.
  voice?: boolean;
  // The media types the site accepts, narrower than the kinds above, such as `['image/png', 'image/jpeg']`.
  // A type ending in `/*` accepts its whole family. Types match in any case and whatever their parameters, so
  // `text/plain` takes a file typed `text/plain;charset=utf-8`.
  accept?: string[];
  // The size the files of one question take together on the way to the model, in bytes.
  maxBytes?: number;
  maxFiles?: number;
}

// Five megabytes leave room for the conversation under the 8 million characters the wallet takes in one
// request, base64 writing 4 characters for 3 bytes.
export const DEFAULT_MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const DEFAULT_MAX_ATTACHMENTS = 10;

// The largest file the page reads, such as a photo before it is drawn again.
export const MAX_READ_BYTES = 50 * 1024 * 1024;

export type AttachmentKind = 'image' | 'pdf' | 'text';

// Why a file was not attached: a type the site or the chat does not take, a question over the size cap or
// over the count.
export type AttachmentRefusal = 'type' | 'size' | 'count';

export type AttachmentCheck =
  | { ok: true; kind: AttachmentKind; mediaType: string }
  | { ok: false; refusal: AttachmentRefusal };

// What the page knows of a file before reading it, as a `File` gives it.
export interface FileFacts {
  name: string;
  type: string;
  size: number;
}

// The text types browsers leave untyped or type in their own way, read from the file's extension.
const TEXT_EXTENSIONS: Record<string, string> = {
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
};

// Images and PDFs a browser leaves untyped, or types as a generic byte stream. A type the browser did
// give, such as image/png, stays that type.
const UNTYPED = new Set(['', 'application/octet-stream']);
const BINARY_EXTENSIONS: Record<string, string> = {
  pdf: PDF_TYPE,
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

// The media type the chat format carries for a file: its own, the text type its extension names, or the
// image or PDF type of a file the browser left untyped.
export function mediaTypeOf({ name, type }: Pick<FileFacts, 'name' | 'type'>): string {
  const extension = name.split('.').pop()?.toLowerCase() ?? '';
  const text = TEXT_EXTENSIONS[extension];
  if (text) {
    return text;
  }
  const binary = UNTYPED.has(type) ? BINARY_EXTENSIONS[extension] : undefined;
  return binary ?? type;
}

function kindOf(mediaType: string): AttachmentKind | null {
  if (mediaType.startsWith('image/')) {
    return 'image';
  }
  if (mediaType === PDF_TYPE) {
    return 'pdf';
  }
  return isTextFile(mediaType) ? 'text' : null;
}

function allowedKind(kind: AttachmentKind, policy: AttachmentPolicy): boolean {
  return kind === 'image' ? policy.images !== false : policy.files !== false;
}

// A media type's type and subtype in lower case, without its parameters: `text/plain` for
// `Text/Plain; charset=UTF-8`. Media types match in any case, and a file's charset says how its text is written,
// not what it is, as `readableType` in chatContent.ts reads it too.
function essenceOf(mediaType: string): string {
  return mediaType.split(';')[0].trim().toLowerCase();
}

function acceptedType(mediaType: string, accept: string[] | undefined): boolean {
  if (!accept?.length) {
    return true;
  }
  const essence = essenceOf(mediaType);
  return accept.some((entry) => {
    const type = essenceOf(entry);
    return type.endsWith('/*') ? essence.startsWith(type.slice(0, -1)) : type === essence;
  });
}

// Whether the policy takes any attachment at all, for the interface to show its attach button.
export function attachmentsOn(policy: AttachmentPolicy | undefined): boolean {
  return Boolean(policy) && (policy?.images !== false || policy?.files !== false);
}

// Whether a file of this media type may be attached, read before the drop from the dragged item's type.
export function acceptsType(mediaType: string, policy: AttachmentPolicy): boolean {
  const kind = kindOf(mediaType);
  return kind !== null && allowedKind(kind, policy) && acceptedType(mediaType, policy.accept);
}

// The check of a file, before the page reads it, against the policy and the count of files the question
// already holds.
export function checkAttachment(file: FileFacts, policy: AttachmentPolicy, heldCount: number): AttachmentCheck {
  const mediaType = mediaTypeOf(file);
  const kind = kindOf(mediaType);
  if (kind === null || !allowedKind(kind, policy) || !acceptedType(mediaType, policy.accept)) {
    return { ok: false, refusal: 'type' };
  }
  if (heldCount >= (policy.maxFiles ?? DEFAULT_MAX_ATTACHMENTS)) {
    return { ok: false, refusal: 'count' };
  }
  if (file.size > MAX_READ_BYTES) {
    return { ok: false, refusal: 'size' };
  }
  return { ok: true, kind, mediaType };
}

// Whether a file the page read fits beside the files the question holds.
export function fitsQuestion(bytes: number, heldBytes: number, policy: AttachmentPolicy): boolean {
  return heldBytes + bytes <= (policy.maxBytes ?? DEFAULT_MAX_ATTACHMENT_BYTES);
}
