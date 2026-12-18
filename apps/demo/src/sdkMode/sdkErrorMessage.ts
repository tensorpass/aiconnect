// The message the bookshop shows for a failed SDK run. Read the fields the SDKs expose without
// loading the SDKs themselves until the visitor chooses one.

interface SdkError {
  apiMessage?: unknown;
  error?: { message?: unknown };
  message?: unknown;
}

export function sdkErrorMessage(reason: unknown, fallback: string): string {
  // Anthropic keeps the message in apiMessage and OpenAI in error.message. Their Error.message
  // can include the HTTP status or the whole response body.
  const error = reason as SdkError | null;
  const message = error?.apiMessage ?? error?.error?.message ?? error?.message ?? reason;
  if (typeof message !== 'string' || !message.trim()) {
    return fallback;
  }

  // Google Gen AI gives us JSON alone before the stream opens and prefixes it with the status
  // afterwards. Anthropic can prefix a body with the HTTP status when the message is missing.
  const body = message.trim().replace(/^(?:got status: [A-Z_]+\.|[45]\d\d)\s+/, '');
  if (!body.startsWith('{')) {
    return message;
  }
  try {
    const detail = (JSON.parse(body) as SdkError).error?.message;
    return typeof detail === 'string' && detail.trim() ? detail : fallback;
  } catch {
    return fallback;
  }
}
