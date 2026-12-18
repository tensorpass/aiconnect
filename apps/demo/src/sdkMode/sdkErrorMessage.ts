// Extracts a readable error message from an AI SDK error, where SDKs such as Google Gen AI or Anthropic serialize
// the provider's JSON error body into `Error.message`, sometimes after other text such as an HTTP status or
// `got status: UNAVAILABLE.`.

type RecordLike = Record<string, unknown>;

// Any text before the first `{`, then a JSON object through the end of the string. A numeric status (`402 {…}`)
// and Google's mid-stream line (`got status: UNAVAILABLE. {…}`) both match; text after the object does not.
const JSON_AFTER_TEXT = /^[^{]*(\{[\s\S]*\})\s*$/;

function asRecord(value: unknown): RecordLike | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as RecordLike : null;
}

function nonEmpty(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

// Reads `error.error.message`, `error.message` or `data.error.message` from structured SDK error payloads.
function structuredMessage(reason: unknown): string | null {
  const root = asRecord(reason);
  if (!root) {
    return null;
  }
  const error = asRecord(root.error);
  const nestedError = asRecord(error?.error);
  const dataError = asRecord(asRecord(root.data)?.error);
  return nonEmpty(nestedError?.message) ?? nonEmpty(error?.message) ?? nonEmpty(dataError?.message);
}

// Reads `error.error.message`, `error.message`, `data.error.message` or a top-level `message` from a parsed JSON
// error body.
function messageFromJson(json: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  const root = asRecord(parsed);
  if (!root) {
    return null;
  }
  return structuredMessage(root) ?? nonEmpty(root.message);
}

/** Extracts the visitor-facing message from an error thrown by an AI SDK runner. */
export function sdkErrorMessage(reason: unknown): string {
  const structured = structuredMessage(reason);
  if (structured) {
    return structured;
  }
  const text = reason instanceof Error ? reason.message : String(reason);
  const direct = messageFromJson(text);
  if (direct) {
    return direct;
  }
  const prefixed = JSON_AFTER_TEXT.exec(text);
  if (prefixed) {
    const parsed = messageFromJson(prefixed[1]);
    if (parsed) {
      return parsed;
    }
  }
  return text;
}
