// A tool call the site's server refuses with a 4xx status (mcpRefusal.ts), over real HTTP. The model reads the status
// and at most the start of the body, whatever page the server or a firewall before it sent.

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { SdkHttpError } from '@modelcontextprotocol/client';
import { McpToolSource } from './mcpToolSource.ts';

const LEGACY = '2025-11-25';

interface Refusal {
  status: number;
  type: string;
  body: string;
}

const RESULTS: Record<string, object> = {
  initialize: { protocolVersion: LEGACY, capabilities: { tools: {} }, serverInfo: { name: 'shop', version: '1' } },
  'tools/list': { tools: [{ name: 'place_order', inputSchema: { type: 'object' } }] },
};

// The error of a call to a shop that answers the handshake and refuses `tools/call`.
async function refusedCall({ status, type, body }: Refusal, context: { after: (fn: () => void) => void }):
  Promise<SdkHttpError> {
  const http = createServer(async (request, response) => {
    const chunks = await request.toArray() as Buffer[];
    const { id, method } = JSON.parse(Buffer.concat(chunks).toString() || '{}') as { id?: number; method?: string };
    if (method === 'tools/call') {
      response.writeHead(status, { 'content-type': type }).end(body);
    } else if (id === undefined) {
      response.writeHead(request.method === 'POST' ? 202 : 405).end();
    } else {
      const result = RESULTS[method ?? ''];
      const answer = result ? { result } : { error: { code: -32_601, message: 'Method not found' } };
      response.writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ jsonrpc: '2.0', id, ...answer }));
    }
  }).listen(0, '127.0.0.1');
  context.after(() => {
    http.closeAllConnections();
    http.close();
  });
  await once(http, 'listening');
  const source = new McpToolSource(`http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`);
  return source.callTool('place_order', {}).then(() => assert.fail('the call went through'), (error) => error);
}

test('a firewall\'s page reaches the model as its status alone', async (context) => {
  const body = `<!DOCTYPE html><html><head><style>${'.box{color:red}'.repeat(400)}</style></head></html>`;
  const error = await refusedCall({ status: 403, type: 'text/html', body }, context);
  assert.equal(error.message, 'the site\'s server answered HTTP 403');
  assert.equal(error.status, 403, 'a headless site still reads the status');
  assert.equal(error.data.text, body, 'and the body');
});

test('a framework\'s stack trace is cut after its first words', async (context) => {
  const trace = Array.from({ length: 60 }, (_, line) => ({ file: '/srv/shop/vendor/framework/Pipeline.php', line }));
  const body = JSON.stringify({ message: 'Too Many Attempts.', trace });
  const error = await refusedCall({ status: 429, type: 'application/json', body }, context);
  assert.match(error.message, /^the site's server answered HTTP 429: \{"message":"Too Many Attempts\."/);
  assert.ok(error.message.length < 350, `${error.message.length} characters`);
});

test('a cut inside an emoji leaves no half of it', async (context) => {
  const body = `${'x'.repeat(299)}\u{1F600}${'y'.repeat(100)}`;
  const error = await refusedCall({ status: 403, type: 'text/plain', body }, context);
  assert.ok(error.message.isWellFormed());
  assert.ok(error.message.endsWith('x'));
});

test('a refusal with no body says its status', async (context) => {
  const error = await refusedCall({ status: 413, type: 'text/plain', body: '' }, context);
  assert.equal(error.message, 'the site\'s server answered HTTP 413');
});

test('a JSON-RPC error sent with a 4xx status keeps its words whole', async (context) => {
  const words = `Out of stock. ${'Next delivery on Monday. '.repeat(30)}`;
  const body = JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32_000, message: words } });
  const error = await refusedCall({ status: 409, type: 'application/json', body }, context);
  assert.ok(error.message.includes(words));
});
