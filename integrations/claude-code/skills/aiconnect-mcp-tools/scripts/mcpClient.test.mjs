// The MCP client of the checks reads the whole tool list. The hardening skill carries its own copy of the client, since
// each skill installs alone, so both copies are read here.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createMcpClient as pentestClient } from '../../aiconnect-hardening/scripts/mcpClient.mjs';
import { createMcpClient as checkClient } from './mcpClient.mjs';

const CLIENTS = { 'mcp-check': checkClient, pentest: pentestClient };

// The names of the tools a client lists from a server that answers each cursor with its page. A cursor without a page
// gets a JSON-RPC error.
async function listedNames(createClient, pages) {
  const server = createServer(async (request, response) => {
    const { id, params } = JSON.parse((await request.toArray()).join(''));
    const result = pages[params.cursor ?? 'first'];
    const answer = result ? { result } : { error: { code: -32602, message: 'Invalid cursor' } };
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ jsonrpc: '2.0', id, ...answer }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { tools } = await createClient(`http://127.0.0.1:${server.address().port}/`).listTools();
    return tools.map((tool) => tool.name);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

const page = (name, nextCursor) => ({ tools: [{ name }], nextCursor });

for (const [name, createClient] of Object.entries(CLIENTS)) {
  test(`${name} lists the tools of every page`, async () => {
    const pages = { first: page('search_books', 'second'), second: page('read_page', 'third'), third: page('buy_book') };
    assert.deepEqual(await listedNames(createClient, pages), ['search_books', 'read_page', 'buy_book']);
  });

  test(`${name} stops at a cursor the server already gave`, async () => {
    const pages = { first: page('search_books', 'second'), second: page('read_page', 'second') };
    assert.deepEqual(await listedNames(createClient, pages), ['search_books', 'read_page']);
  });

  test(`${name} lists no tool when a page fails, so the check fails`, async () => {
    assert.deepEqual(await listedNames(createClient, { first: page('search_books', 'missing') }), []);
  });
}
