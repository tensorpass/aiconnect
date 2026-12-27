// The main entry point gives no `McpToolSource` value, so a bundler can split its module, and the MCP client and
// `zod` it depends on, into a chunk loaded only once a question runs, through the `@tensorpass/aiconnect/mcp` entry
// point `mcpModule.ts` dynamically imports (see `loadMcp`). A static re-export here would keep that module in the
// statically imported graph of every page that imports `@tensorpass/aiconnect`, and defeat the dynamic import.

import assert from 'node:assert/strict';
import { test } from 'node:test';

test('the main entry point exports no McpToolSource value', async () => {
  const index = await import('./index.ts');
  assert.equal('McpToolSource' in index, false);
});

test('McpToolSource stays reachable from its own entry point', async () => {
  const mcp = await import('./mcpToolSource.ts');
  assert.equal(typeof mcp.McpToolSource, 'function');
});
