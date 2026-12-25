// The MCP check reports and enforces result sizes in UTF-8 bytes.

import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./mcp-check.mjs', import.meta.url));
const TOOL = {
  name: 'read_doc',
  description: 'Reads documentation and returns the matching page to the caller.',
  annotations: { readOnlyHint: true },
  inputSchema: {
    type: 'object',
    properties: { query: { type: 'string', description: 'The documentation query', maxLength: 100 } },
    required: ['query'],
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

async function runCheck(t, text) {
  const server = createMcpServer(text);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [SCRIPT, '--url', url], (error, stdout, stderr) => {
      if (error && typeof error.code !== 'number') {
        reject(error);
        return;
      }
      resolve({ exitCode: error?.code ?? 0, stdout, stderr });
    });
  });
}

const cases = [
  { name: 'ASCII at the limit', text: 'a'.repeat(20_000), bytes: 20_000, passes: true },
  { name: 'ASCII over the limit', text: 'a'.repeat(20_001), bytes: 20_001, passes: false },
  { name: 'multilingual text at the limit', text: 'é'.repeat(10_000), bytes: 20_000, passes: true },
  { name: 'multilingual text over the limit', text: '书'.repeat(6_667), bytes: 20_001, passes: false },
];

for (const { name, text, bytes, passes } of cases) {
  test(`mcp-check measures ${name} in UTF-8 bytes`, async (t) => {
    const { exitCode, stdout } = await runCheck(t, text);
    const outcome = passes ? 'PASS' : 'FAIL';
    assert.ok(stdout.includes(`${outcome}  read_doc {"query":"test"}  results, ${bytes} bytes,`), stdout);
    assert.equal(exitCode, passes ? 0 : 1);
  });
}
