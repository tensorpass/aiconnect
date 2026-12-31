// What the model reads when the site's MCP server refuses a tool call with a 4xx status. The MCP client puts the whole
// body in its error's message, and the body may be the page of a firewall or a framework's stack trace: the visitor's
// account would pay for it in every later question of the conversation.

import { SdkHttpError } from '@modelcontextprotocol/client';
import { isJsonRpcError } from './neverAnswered.ts';

// As much of the body as the page keeps of a provider's refusal (webAccounts/openAiCompatibleSession.ts).
const DETAIL_LENGTH = 300;

// The error with the status and the start of the body as its message. An HTML page starts with markup that says
// nothing, so its status stands alone. A JSON-RPC error is the server's own answer to the call and stays whole. The
// status and the body stay in `data`, and the client's error stays as the cause.
export function shortRefusal(error: unknown): unknown {
  if (!(error instanceof SdkHttpError) || isJsonRpcError(error.data.text)) {
    return error;
  }
  const body = String(error.data.text ?? '').trim();
  // Half an emoji at the cut would have Claude and ChatGPT refuse the whole request (#2129).
  const detail = body.startsWith('<') ? '' : body.slice(0, DETAIL_LENGTH).replace(/\p{Surrogate}$/u, '');
  const message = `the site's server answered HTTP ${error.status}${detail && `: ${detail}`}`;
  return new SdkHttpError(error.code, message, error.data, { cause: error });
}
