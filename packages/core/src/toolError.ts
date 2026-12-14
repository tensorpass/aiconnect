// A failed tool's result as the model reads it: the failure's words after one fixed prefix. The chat format has no
// flag for a failed result, so without the prefix the model reads the failure as the tool's answer. The
// conversation loop, McpToolSource, and the Anthropic and Gemini protocols write it, and the modules read it to show
// that a tool failed.
//
// A call that started and whose result never came reads as interrupted, with an unknown outcome: the page closed or
// the answer stopped while it ran (the kept conversation of @tensorpass/aiconnect-react), or the site's MCP server sent
// nothing within its limit (McpToolSource). Such a call may have acted on the server, so the model checks before
// doing it again.

const PREFIX = 'Tool error: ';

export function toolError(message: string): string {
  return `${PREFIX}${message}`;
}

export function isToolError(result: string): boolean {
  return result.startsWith(PREFIX);
}

export const INTERRUPTED_RESULT = toolError(
  'This action was interrupted. Its outcome is unknown; check before doing it again.',
);
