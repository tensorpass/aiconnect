// What the model reads of an MCP tool result. The chat format gives a tool's answer to the model as text, so every
// block of the result becomes text and none is dropped. A result of text blocks alone reads as their text, as the
// tool wrote it. Any other result reads as one JSON document holding each block, plus the structured content when no
// text block already holds it: the answer guard reads the addresses of a JSON result as the tool's own (see
// `toolFields` in answerGuard.ts), so the address of a resource or of a resource link is a link the answer may give.
// The model receives no image, sound or binary resource: the document says what each one is, and its base64 stays
// out of the text, so neither the model nor the guard reads it.

import type { CallToolResult, ContentBlock, EmbeddedResource } from '@modelcontextprotocol/client';

// Stands in for the bytes of an image, a sound or a binary resource.
const NOT_INCLUDED = 'not included';

type ResultContent = Pick<CallToolResult, 'content' | 'structuredContent'>;

// A text as it sits in the document: the value it holds when it is a JSON object or list, so the guard reads its
// fields as it reads a result in JSON, and the text itself otherwise.
function textValue(text: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null ? parsed : text;
  } catch {
    return text;
  }
}

// The size in bytes of what a base64 string encodes, read from its length, so the data is never decoded.
function decodedSize(base64: string): number {
  const padding = base64.length - base64.replace(/=+$/, '').length;
  return Math.floor((base64.length * 3) / 4) - padding;
}

function resourceValue({ resource }: EmbeddedResource): Record<string, unknown> {
  const { uri, mimeType } = resource;
  if ('text' in resource) {
    return { type: 'resource', uri, mimeType, text: textValue(resource.text) };
  }
  return { type: 'resource', uri, mimeType, size: decodedSize(resource.blob), data: NOT_INCLUDED };
}

// One block as the model reads it. Fields a block leaves out are left out of the document by `JSON.stringify`.
function blockValue(block: ContentBlock): unknown {
  switch (block.type) {
    case 'text':
      return textValue(block.text);
    case 'image':
    case 'audio':
      return { type: block.type, mimeType: block.mimeType, size: decodedSize(block.data), data: NOT_INCLUDED };
    case 'resource_link': {
      const { name, title, uri, description, mimeType, size } = block;
      return { type: 'resource_link', name, title, uri, description, mimeType, size };
    }
    case 'resource':
      return resourceValue(block);
    default:
      // A type of a later revision of the protocol, whose fields this client does not know.
      return { type: (block as { type: string }).type, data: NOT_INCLUDED };
  }
}

// Whether a text block holds the structured content as JSON, as the specification asks a tool to add.
function mirrors(block: ContentBlock, structured: unknown): boolean {
  if (block.type !== 'text') {
    return false;
  }
  try {
    return JSON.stringify(JSON.parse(block.text)) === JSON.stringify(structured);
  } catch {
    return false;
  }
}

export function toolResultText({ content = [], structuredContent }: ResultContent): string {
  const structured = structuredContent === undefined || content.some((block) => mirrors(block, structuredContent))
    ? undefined
    : structuredContent;
  if (structured === undefined && content.every((block) => block.type === 'text')) {
    return content.map((block) => block.text).join('\n');
  }
  if (content.length === 0) {
    return JSON.stringify(structured);
  }
  return JSON.stringify({ content: content.map(blockValue), structuredContent: structured });
}
