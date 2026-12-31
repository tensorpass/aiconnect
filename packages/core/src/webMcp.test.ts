// The WebMCP registration of a site's tools (webMcp.ts): the detection of document.modelContext and
// navigator.modelContext, a call the agent makes, a failing call, and the function that removes the tools.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerWebMcpTools, webMcpContext, webMcpResultText, type WebMcpContext, type WebMcpTool } from './webMcp.ts';
import type { ToolCallOptions, ToolDefinition, ToolSource } from './types.ts';

function fakeSource(tools: ToolDefinition[], calls: string[] = []): ToolSource {
  return {
    async listTools() {
      return tools;
    },
    async callTool(name: string, args: Record<string, unknown>, options?: ToolCallOptions) {
      calls.push(`${name}:${JSON.stringify(args)}:${options?.signal ? 'signal' : 'no-signal'}`);
      if (name === 'broken') {throw new Error('the shop is closed');}
      return [{ type: 'text', text: `found ${String(args.q)}` }];
    },
  };
}

function fakeContext() {
  const registered: { tool: WebMcpTool; signal?: AbortSignal }[] = [];
  const context: WebMcpContext = {
    registerTool(tool, options) {
      registered.push({ tool, signal: options?.signal });
    },
  };
  return { context, registered };
}

const search: ToolDefinition = {
  name: 'search',
  description: 'Search the catalog',
  inputSchema: { type: 'object', properties: { q: { type: 'string' } } },
  annotations: { readOnlyHint: true, destructiveHint: false },
};

test('detects document.modelContext first, then the older navigator.modelContext', () => {
  const onDocument = { registerTool() {} };
  const onNavigator = { registerTool() {} };
  const both = { document: { modelContext: onDocument }, navigator: { modelContext: onNavigator } };
  assert.equal(webMcpContext(both), onDocument);
  assert.equal(webMcpContext({ document: {}, navigator: { modelContext: onNavigator } }), onNavigator);
});

test('a browser with neither object gets no registration and no error', async () => {
  assert.equal(webMcpContext({ document: {}, navigator: {} }), null);
  const unregister = await registerWebMcpTools(fakeSource([search]), null);
  assert.equal(typeof unregister, 'function');
  unregister();
});

test('registers each tool with its name, description, input schema and read only hint', async () => {
  const { context, registered } = fakeContext();
  await registerWebMcpTools(fakeSource([search, { ...search, name: 'order', annotations: undefined }]), context);
  assert.deepEqual(registered.map((r) => r.tool.name), ['search', 'order']);
  assert.equal(registered[0].tool.description, 'Search the catalog');
  assert.deepEqual(registered[0].tool.inputSchema, search.inputSchema);
  assert.deepEqual(registered[0].tool.annotations, { readOnlyHint: true });
  assert.equal(registered[1].tool.annotations, undefined);
});

test('execute runs the source call with the agent input and returns its text', async () => {
  const { context, registered } = fakeContext();
  const calls: string[] = [];
  await registerWebMcpTools(fakeSource([search], calls), context);
  const text = await registered[0].tool.execute({ q: 'le guin' }, { signal: new AbortController().signal });
  assert.equal(text, 'found le guin');
  assert.deepEqual(calls, ['search:{"q":"le guin"}:signal']);
});

test('a failing call rejects, so the agent sees the error', async () => {
  const { context, registered } = fakeContext();
  await registerWebMcpTools(fakeSource([{ ...search, name: 'broken' }]), context);
  await assert.rejects(registered[0].tool.execute({ q: 'x' }, {}), /the shop is closed/);
});

test('the function it returns aborts the signal of every tool it registered', async () => {
  const { context, registered } = fakeContext();
  const unregister = await registerWebMcpTools(fakeSource([search, { ...search, name: 'order' }]), context);
  assert.ok(registered.every((r) => r.signal && !r.signal.aborted));
  unregister();
  assert.ok(registered.every((r) => r.signal?.aborted));
});

test('webMcpResultText keeps a string and joins text parts, leaving out images', () => {
  assert.equal(webMcpResultText('ok'), 'ok');
  assert.equal(
    webMcpResultText([
      { type: 'text', text: 'one' },
      { type: 'image', mimeType: 'image/png', data: 'AAAA' } as never,
      { type: 'text', text: 'two' },
    ]),
    'one\ntwo',
  );
});
