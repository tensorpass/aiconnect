// The MCP client and its schema library stay out of the Web Components script: the script beside it brings them
// on the first question to a site's MCP server, so a chat draws without them. That script makes no function from a
// string, so a page whose Content Security Policy has no 'unsafe-eval' reports nothing.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { elementsBundle, mcpBundle } from '../bundles.ts';

// The inputs of a bundle that come from `pkg` in node_modules.
async function inputsFrom(options: typeof elementsBundle | typeof mcpBundle, pkg: string): Promise<string[]> {
  const { metafile } = await build({ ...options, write: false, sourcemap: false });
  const output = Object.values(metafile.outputs)[0];
  return Object.keys(output.inputs).filter((input) => input.includes(`node_modules/${pkg}/`));
}

test('the Web Components script loads the MCP client from the script beside it', async () => {
  assert.deepEqual(await inputsFrom(elementsBundle, '@modelcontextprotocol'), []);
  assert.deepEqual(await inputsFrom(elementsBundle, 'zod'), []);
  assert.ok((await inputsFrom(mcpBundle, '@modelcontextprotocol')).length > 0);
  const { outputFiles } = await build({ ...elementsBundle, write: false, sourcemap: false, metafile: false });
  assert.ok(outputFiles[0].text.includes('aiconnect-mcp.js'), 'the script names the MCP client beside it');
});

test('the MCP client beside the Web Components script exports McpToolSource', async () => {
  const { metafile } = await build({ ...mcpBundle, write: false });
  assert.deepEqual(Object.values(metafile.outputs)[0].exports, ['McpToolSource']);
});

// Answers the MCP client as a site's server with one tool, whose result has text where a list of parts belongs.
async function answerMcp(_url: string | URL, init?: RequestInit): Promise<Response> {
  if (init?.method !== 'POST') {
    return new Response(null, { status: 405 });
  }
  const { id, method } = JSON.parse(String(init.body)) as { id?: number; method: string };
  if (id === undefined) {
    return new Response(null, { status: 202 });
  }
  const results: Record<string, unknown> = {
    initialize: {
      protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'shop', version: '1' },
    },
    'tools/list': { tools: [{ name: 'search', inputSchema: { type: 'object' } }] },
    'tools/call': { content: 'not a list' },
  };
  const answer = method in results ? { result: results[method] } : { error: { code: -32601, message: 'Unknown' } };
  return Response.json({ jsonrpc: '2.0', id, ...answer });
}

test('the MCP client makes no function from a string and still checks what a server sends', async (t) => {
  const { outputFiles } = await build({ ...mcpBundle, write: false, metafile: false });
  const { Function: native } = globalThis;
  t.after(() => {
    globalThis.Function = native;
  });
  let made = 0;
  // A page's policy refuses `Function(...)` and `new Function(...)` alike.
  const make = (args: string[]): object => {
    made += 1;
    return Reflect.construct(native, args) as object;
  };
  globalThis.Function = new Proxy(native, {
    apply: (_target, _self, args: string[]) => make(args),
    construct: (_target, args: string[]) => make(args),
  });
  const script = Buffer.from(outputFiles[0].contents).toString('base64');
  const { McpToolSource } = await import(`data:text/javascript;base64,${script}`) as
    typeof import('@tensorpass/aiconnect/mcp');
  const source = new McpToolSource('https://shop.example/mcp', 'test', { fetch: answerMcp, announce: false });
  assert.deepEqual((await source.listTools()).map(({ name }) => name), ['search']);
  await assert.rejects(source.callTool('search', {}), /expected array, received string/);
  assert.equal(made, 0);
  // The setting that turns this off is the script's own, not one the site's copy of the library reads.
  assert.equal(Reflect.has(Reflect.get(globalThis, '__zod_globalConfig') as object, 'jitless'), false);
});
