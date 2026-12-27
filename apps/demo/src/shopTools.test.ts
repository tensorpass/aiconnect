// The MCP client and its schema library stay out of the playground's first load: the demo's own tools load them on
// the first question that needs them, as the modules do for a site's MCP server.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import type { Rolldown } from 'vite';

const DEMO = fileURLToPath(new URL('..', import.meta.url));
const MCP_CLIENT = 'node_modules/@modelcontextprotocol/';

// The modules the browser downloads before the page runs: the entry's own and those of the chunks it imports.
function firstLoad(chunks: Map<string, Rolldown.OutputChunk>, entry: Rolldown.OutputChunk): string[] {
  const files = new Set([entry.fileName]);
  for (const file of files) {
    chunks.get(file)?.imports.forEach((name) => files.add(name));
  }
  return [...files].flatMap((file) => chunks.get(file)?.moduleIds ?? []);
}

test('the playground loads the MCP client in a chunk of its own, after its first load', async () => {
  const built = await build({ root: DEMO, logLevel: 'silent', build: { write: false } });
  const { output } = built as Rolldown.RolldownOutput;
  const chunks = new Map(output.filter((file) => file.type === 'chunk').map((chunk) => [chunk.fileName, chunk]));
  const main = [...chunks.values()].find((chunk) => chunk.isEntry && chunk.name === 'main');
  assert.ok(main, 'the demo has its main page');
  assert.deepEqual(firstLoad(chunks, main).filter((id) => id.includes(MCP_CLIENT)), []);
  const later = [...chunks.values()].filter((chunk) => chunk.moduleIds.some((id) => id.includes(MCP_CLIENT)));
  assert.ok(later.length > 0, 'a later chunk holds the MCP client');
});
