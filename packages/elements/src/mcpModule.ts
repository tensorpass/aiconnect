// The Web Components' MCP client: the copy published beside their script (mcpEntry.ts), loaded on the first
// question to a site's MCP server, in place of the module of the same name in the React package.

import { besideElements } from './besideElements.ts';

// A failed module evaluation is remembered by URL. Only a later request after a failure needs a fresh
// address. Concurrent callers share the same attempt, and a successful import keeps its address.
let attempt = 0;

export async function loadMcp(): Promise<typeof import('@tensorpass/aiconnect/mcp')> {
  const current = attempt;
  const script = besideElements('aiconnect-mcp.js');
  const url = current ? `${script}?retry=${current}` : script;
  try {
    return await import(url) as typeof import('@tensorpass/aiconnect/mcp');
  } catch (error) {
    if (attempt === current) {
      attempt++;
    }
    throw error;
  }
}
