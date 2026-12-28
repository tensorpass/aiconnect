// The arguments of a tool call, read from the JSON text a model wrote for them. The wire protocols read it from
// the calls an app's AI SDK sends back, and the web accounts from the calls a provider streams. Both refuse a
// text that is not a JSON object, so no tool runs with arguments its model did not write. The conversation loop reads
// the calls of every session's answer with `answerCallArguments`, and runs a call only when `isArgumentObject` holds
// for its arguments: a rule's `when` reads the fields of an object, so a string, an array or a number would slip past
// a predicate that reads a field.
//
// Some free-answer providers prepend a stray `<value#xxxxxxxx>` tag to tool argument values, which corrupts text
// arguments and turns structured arguments (such as arrays) into strings that fail JSON parsing. Leading tags are
// stripped once here, and when a tool's inputSchema declares a non-string JSON type, a stringified value is parsed
// back into the expected type.

// The characters of a refused text quoted in its error.
const QUOTED_LENGTH = 100;

// A stray provider placeholder tag that can appear at the start of a tool argument value, followed by whitespace.
const VALUE_TAG_PREFIX = /^(?:<value#[0-9a-f]{8}>\s*)+/i;

// The start of a refused text, for its error. A cut between the two halves of a surrogate pair, as an emoji is
// written, would end the quote with half a character, so the cut moves back before it.
function quoted(raw: string): string {
  const end = Math.min(raw.length, QUOTED_LENGTH);
  const code = raw.charCodeAt(end - 1);
  const splitsPair = end < raw.length && code >= 0xd800 && code <= 0xdbff;
  return raw.slice(0, splitsPair ? end - 1 : end);
}

// Whether a call's arguments are an object of named fields, as a JSON object reads: null, an array, a string, a number,
// a boolean, undefined, a Map or a Date are not. The tag is read in place of the prototype, so an object made in
// another frame counts as well.
export function isArgumentObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && Object.prototype.toString.call(value) === '[object Object]';
}

function schemaTypes(schema: Record<string, unknown> | undefined): string[] {
  if (!schema) {
    return [];
  }
  if (typeof schema.type === 'string') {
    return [schema.type];
  }
  if (Array.isArray(schema.type)) {
    return schema.type.filter((entry): entry is string => typeof entry === 'string');
  }
  return [];
}

function matchesSchemaType(value: unknown, types: string[]): boolean {
  for (const type of types) {
    if (type === 'array' && Array.isArray(value)) {
      return true;
    }
    if (type === 'object' && isArgumentObject(value)) {
      return true;
    }
    if (type === 'number' && typeof value === 'number' && Number.isFinite(value)) {
      return true;
    }
    if (type === 'integer' && typeof value === 'number' && Number.isInteger(value)) {
      return true;
    }
    if (type === 'boolean' && typeof value === 'boolean') {
      return true;
    }
    if (type === 'null' && value === null) {
      return true;
    }
  }
  return false;
}

function cleanStringValue(value: string, schema: Record<string, unknown> | undefined): unknown {
  const cleaned = value.replace(VALUE_TAG_PREFIX, '');
  const hadTag = cleaned !== value;
  const types = schemaTypes(schema);
  // A string that never carried the tag stays a string, even when the schema asks for another JSON type.
  if (hadTag && types.length > 0 && !types.includes('string')) {
    try {
      const parsed: unknown = JSON.parse(cleaned);
      if (matchesSchemaType(parsed, types)) {
        return cleanArgumentValue(parsed, schema);
      }
    } catch {
      // Not valid JSON; keep the tag-stripped string so the tool or validator reports the mismatch.
    }
  }
  return cleaned;
}

function cleanArgumentValue(value: unknown, schema: Record<string, unknown> | undefined): unknown {
  if (typeof value === 'string') {
    return cleanStringValue(value, schema);
  }
  if (Array.isArray(value)) {
    const itemSchema = schema && isArgumentObject(schema.items) ? schema.items : undefined;
    let changed = false;
    const next = value.map((item) => {
      const cleaned = cleanArgumentValue(item, itemSchema);
      if (cleaned !== item) {
        changed = true;
      }
      return cleaned;
    });
    return changed ? next : value;
  }
  if (isArgumentObject(value)) {
    const properties = schema && isArgumentObject(schema.properties) ? schema.properties : undefined;
    let changed = false;
    const next: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      const propSchema = properties && isArgumentObject(properties[key]) ? properties[key] : undefined;
      const cleaned = cleanArgumentValue(value[key], propSchema);
      if (cleaned !== value[key]) {
        changed = true;
      }
      Object.defineProperty(next, key, { value: cleaned, enumerable: true, writable: true, configurable: true });
    }
    return changed ? next : value;
  }
  return value;
}

// Strips leading `<value#xxxxxxxx>` provider tags from string values and recovers stringified JSON values whose
// inputSchema declares a non-string type. Returns the original object when nothing changed.
export function cleanToolArguments(
  args: Record<string, unknown>,
  inputSchema?: Record<string, unknown>,
): Record<string, unknown> {
  return cleanArgumentValue(args, inputSchema) as Record<string, unknown>;
}

// An empty text names no argument. A tool takes its arguments by name, so JSON that parses as null, an array or
// a scalar names none either, and is refused like a text that is not JSON.
export function parseToolArguments(
  raw: string | undefined,
  inputSchema?: Record<string, unknown>,
): Record<string, unknown> {
  if (!raw?.trim()) {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new SyntaxError(`Tool call arguments are not JSON: ${quoted(raw)}`);
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new TypeError(`Tool call arguments are not a JSON object: ${quoted(raw)}`);
  }
  return cleanToolArguments(parsed as Record<string, unknown>, inputSchema);
}

// The arguments of a call in a session's answer, read once where the conversation loop reads the answer. A provider
// that passes the model's text on sends them as a JSON text, which is read with the shared parser, so the approval
// gate, the hooks and the tool all read the object it holds. Any other value, and a text the parser refuses, stays as
// it came, and the loop answers that call with a tool error in place of its run.
export function answerCallArguments(value: unknown, inputSchema?: Record<string, unknown>): unknown {
  if (typeof value === 'string') {
    try {
      return parseToolArguments(value, inputSchema);
    } catch {
      return value;
    }
  }
  if (isArgumentObject(value)) {
    return cleanToolArguments(value, inputSchema);
  }
  return value;
}
