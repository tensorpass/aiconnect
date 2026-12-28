// A failed module evaluation stays attached to its URL, even after the server fixes the script.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

test('the next question can load a repaired MCP script without a page reload', async (context) => {
  const dir = await mkdtemp(join(tmpdir(), 'bookshop-'));
  context.after(() => rm(dir, { recursive: true, force: true }));
  const script = join(dir, 'aiconnect-mcp.js');
  const baseURI = pathToFileURL(join(dir, 'index.html')).href;
  const globals = { document: { baseURI }, HTMLScriptElement: class {} };
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    context.after(() => {
      if (previous) {
        Object.defineProperty(globalThis, name, previous);
      } else {
        Reflect.deleteProperty(globalThis, name);
      }
    });
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }
  const { loadMcp } = await import('./mcpModule.ts');
  await writeFile(script, 'throw new Error(\'broken script\'); export class McpToolSource {}');
  await assert.rejects(loadMcp(), /broken script/);
  await writeFile(script, 'export class McpToolSource {}');
  const repaired = await loadMcp();
  assert.equal(typeof repaired.McpToolSource, 'function');
  assert.equal(await loadMcp(), repaired);
});
