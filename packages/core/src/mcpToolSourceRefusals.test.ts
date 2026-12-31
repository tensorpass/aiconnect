// A `tools/call` that the site's MCP server refuses with an error status and a body of its own (mcpToolSource.ts). The
// MCP client puts the whole body in the error's message, and the conversation loop gives that message to the model,
// so the body of a firewall's page or of a rate limit's stack trace would be read and paid for by the visitor's AI
// account, and stay in the conversation. The model reads the start of such a body, as it does for a provider's refusal
// (webAccounts/openAiCompatibleSession.ts). A JSON-RPC error is the server's own answer and stays whole.

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { McpToolSource } from './mcpToolSource.ts';

// The longest part of a refusal's body that the model reads.
const DETAIL_LENGTH = 300;

const PREFIX = 'Error POSTing to endpoint: ';

// A shop's MCP server that refuses every `tools/call` with `refuse`.
function refusingServer(refuse: (response: ServerResponse) => void): Server {
  return createServer(async (request, response) => {
    const body = await new Response(request as unknown as ReadableStream).text();
    if (body.includes('"tools/call"')) {
      refuse(response);
      return;
    }
    const server = new McpServer({ name: 'bookshop', version: '1.0.0' });
    server.registerTool('book_visit', { description: 'Book a visit' }, async () => ({ content: [] }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    await transport.handleRequest(request, response, body ? JSON.parse(body) : undefined);
  });
}

async function listening(http: Server, context: { after: (fn: () => void) => void }): Promise<string> {
  http.listen(0, '127.0.0.1');
  context.after(() => {
    http.closeAllConnections();
    http.close();
  });
  await once(http, 'listening');
  return `http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`;
}

// What the model reads of a refused call: the message of the error the call rejects with, and its status.
async function refusalOf(refuse: (response: ServerResponse) => void, context: { after: (fn: () => void) => void }) {
  const source = new McpToolSource(await listening(refusingServer(refuse), context));
  await source.listTools();
  const error = await source.callTool('book_visit', {}).catch((reason: unknown) => reason) as Error & {
    status?: number;
  };
  assert.ok(error instanceof Error, 'the call rejects');
  return error;
}

test('the page of a firewall that refuses a call reaches the model as its first 300 characters', async (context) => {
  const style = '.box{color:red}'.repeat(400);
  const page = `<!DOCTYPE html><html><head><style>${style}</style></head><body>Blocked</body></html>`;
  const error = await refusalOf((response) => {
    response.writeHead(403, { 'content-type': 'text/html' }).end(page);
  }, context);
  assert.equal(error.message, `${PREFIX}${page.slice(0, DETAIL_LENGTH)}`);
  assert.equal(error.status, 403, 'the status stays');
});

test('the stack trace of a rate limit reaches the model as its first 300 characters', async (context) => {
  const trace = Array.from({ length: 200 }, (_, line) => ({ file: `/var/www/vendor/laravel/${line}.php`, line }));
  const body = JSON.stringify({ message: 'Too Many Attempts.', exception: 'ThrottleRequestsException', trace });
  const error = await refusalOf((response) => {
    response.writeHead(429, { 'content-type': 'application/json' }).end(body);
  }, context);
  assert.equal(error.message, `${PREFIX}${body.slice(0, DETAIL_LENGTH)}`);
  assert.equal(error.status, 429);
});

test('a short refusal reaches the model whole', async (context) => {
  const error = await refusalOf((response) => {
    response.writeHead(429, { 'content-type': 'text/plain' }).end('Too many requests');
  }, context);
  assert.equal(error.message, `${PREFIX}Too many requests`);
});

test('a refusal of exactly 300 characters reaches the model whole', async (context) => {
  const body = 'x'.repeat(DETAIL_LENGTH);
  const error = await refusalOf((response) => {
    response.writeHead(403, { 'content-type': 'text/plain' }).end(body);
  }, context);
  assert.equal(error.message, `${PREFIX}${body}`);
});

test('a cut that falls inside an emoji does not leave half of it', async (context) => {
  const body = `${'x'.repeat(DETAIL_LENGTH - 1)}\u{1F600}${'y'.repeat(100)}`;
  const error = await refusalOf((response) => {
    response.writeHead(403, { 'content-type': 'text/plain' }).end(body);
  }, context);
  assert.ok(error.message.isWellFormed(), 'the message holds no half of an emoji');
  assert.equal(error.message, `${PREFIX}${'x'.repeat(DETAIL_LENGTH - 1)}`);
});

test('a JSON-RPC error of the server stays whole, however long', async (context) => {
  const message = `Out of stock: ${'the barber is booked. '.repeat(40)}`;
  const error = await refusalOf((response) => {
    const answer = { jsonrpc: '2.0', id: null, error: { code: -32_603, message } };
    response.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
  }, context);
  assert.ok(message.length > DETAIL_LENGTH);
  assert.ok(error.message.includes(message), 'the model reads the whole message of the server');
});
