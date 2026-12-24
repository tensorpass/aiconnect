// The example's MCP server on the 2026-07-28 revision: server/discover answers instead of the 400
// that sent every current client through a refused request and a second handshake (#1275), a 2025
// client still lists and calls the search through the legacy fallback, and the search itself keeps
// its mood and page-limit behaviour. Spawns server.mjs on its fixed example port, as a visitor would.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { McpToolSource } from '../../packages/core/src/mcpToolSource.ts';

const serverPath = fileURLToPath(new URL('./server.mjs', import.meta.url));
const base = 'http://127.0.0.1:7107/api/mcp';
let child;

before(async () => {
  child = spawn(process.execPath, [serverPath], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('Bookshop on')) {
        resolve();
      }
    });
    child.once('exit', (code) => reject(new Error(`the example server exited early with ${code}`)));
  });
});

after(() => {
  child?.kill();
});

async function rpc(method, params, id = 1, extra = {}) {
  const response = await fetch(base, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    ...extra,
  });
  const text = await response.text();
  try {
    return { status: response.status, payload: JSON.parse(text) };
  } catch {
    // Streamable HTTP answers event-stream: the JSON-RPC message rides in a data: line.
    const data = text.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim());
    return { status: response.status, payload: data.length > 0 ? JSON.parse(data.at(-1)) : null };
  }
}

test('a current client lists and calls in 3 requests with none refused, where the 1.x server took 6 with 2 refused (#1275)', async () => {
  let requests = 0;
  const refused = [];
  const countingFetch = async (url, init) => {
    requests += 1;
    const response = await fetch(url, init);
    if (response.status >= 400) {
      refused.push(response.status);
    }
    return response;
  };
  const source = new McpToolSource(base, 'Bookshop', { fetch: countingFetch, announce: false });
  const tools = await source.listTools();
  assert.deepEqual(tools.map((tool) => tool.name), ['search_books']);
  const out = await source.callTool('search_books', { mood: 'calm' });
  assert.match(String(out), /Piranesi/);
  assert.equal(requests, 3);
  assert.deepEqual(refused, []);
});

test('a 2025 client still initializes, lists the annotated search and calls it', async () => {
  const initialized = await rpc('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'test', version: '0.1.0' },
  });
  assert.equal(initialized.status, 200);
  assert.equal(initialized.payload.result.serverInfo.name, 'bookshop');
  const listed = await rpc('tools/list', {}, 2);
  const search = listed.payload.result.tools.find((tool) => tool.name === 'search_books');
  assert.ok(search);
  assert.equal(search.annotations.readOnlyHint, true);
  assert.ok(search.inputSchema.properties.mood.enum.includes('calm'));
  const called = await rpc('tools/call', { name: 'search_books', arguments: { mood: 'calm' } }, 3);
  const text = called.payload.result.content[0].text;
  assert.match(text, /Piranesi/);
  assert.doesNotMatch(text, /The Hobbit/);
});

test('an unknown tool is a tool error, and a refused origin gets 403', async () => {
  const called = await rpc('tools/call', { name: 'nope', arguments: {} }, 4);
  // The modern handler answers an unknown tool with a JSON-RPC error, where 1.x used a tool result.
  assert.equal(called.payload.error?.code, -32602);
  const refused = await fetch(base, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://elsewhere.example' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/list', params: {} }),
  });
  assert.equal(refused.status, 403);
});
