// The hardening checks compare and report MCP result sizes in UTF-8 bytes.

import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import test from 'node:test';
import { runMcpChecks } from './mcpChecks.mjs';

const TOOL = {
  name: 'read_doc',
  description: 'Reads documentation and returns the matching page to the caller.',
  annotations: { readOnlyHint: true },
  inputSchema: {
    type: 'object',
    properties: { query: { type: 'string', description: 'The documentation query', maxLength: 100 } },
  },
};

function createMcpServer(text) {
  return createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) {
      chunks.push(chunk);
    }
    const { id, method } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (method === 'notifications/initialized') {
      response.writeHead(202).end();
      return;
    }
    const result = method === 'initialize'
      ? { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'test' } }
      : method === 'tools/list'
        ? { tools: [TOOL] }
        : { content: [{ type: 'text', text }] };
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ jsonrpc: '2.0', id, result }));
  });
}

const cases = [
  { name: 'ASCII at the limit', text: 'a'.repeat(20_000), bytes: 20_000, passes: true },
  { name: 'ASCII over the limit', text: 'a'.repeat(20_001), bytes: 20_001, passes: false },
  { name: 'multilingual text at the limit', text: 'é'.repeat(10_000), bytes: 20_000, passes: true },
  { name: 'multilingual text over the limit', text: '书'.repeat(6_667), bytes: 20_001, passes: false },
];

for (const { name, text, bytes, passes } of cases) {
  test(`hardening measures ${name} in UTF-8 bytes`, async (t) => {
    const server = createMcpServer(text);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const results = await runMcpChecks({
      url: `http://127.0.0.1:${server.address().port}`,
      policy: {},
      burst: 0,
    });
    const sizeChecks = results.filter((result) => result.name.includes('returns at most 20000 bytes'));
    assert.equal(sizeChecks.length, 4);
    assert.deepEqual(sizeChecks.map(({ ok, detail }) => ({ ok, detail })), Array.from({ length: 4 }, () => ({
      ok: passes,
      detail: `${bytes} bytes`,
    })));
  });
}
