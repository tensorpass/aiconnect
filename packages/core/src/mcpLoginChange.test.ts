// A page that signs a visitor in or out without loading a new page tells its tool source (`authorizationChanged`), and
// the source leaves the session the server made for the earlier login. The server here gives each session to the
// customer who opened it and refuses it to anyone else, as the MCP specification asks of a server with sessions.

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { McpToolSource } from './mcpToolSource.ts';

type TestContext = { after: (cleanup: () => void) => void };

// The shop's page with its MCP server. `customer` is who the page's cookie names, `streams` holds the event streams of
// its connections, and `asked` settles once the server read a request of `late`, whose handshake it answers with an
// error when `refuse` is called. `place_order` answers with the customer of its session, once `hold` settles if set.
async function shop(context: TestContext) {
  const page = {
    customer: 'guest', streams: [] as AbortSignal[], hold: undefined as (() => Promise<void>) | undefined,
  };
  const { promise: asked, resolve: ask } = Promise.withResolvers<void>();
  const { promise: refused, resolve: refuse } = Promise.withResolvers<void>();
  const sessions = new Map<string, { customer: string; transport: StreamableHTTPServerTransport }>();
  const http = createServer(async (request, response) => {
    const customer = String(request.headers['x-customer']);
    if (customer === 'late') {
      ask();
      await refused;
      response.writeHead(503).end();
      return;
    }
    const known = sessions.get(String(request.headers['mcp-session-id']));
    if (known) {
      if (known.customer !== customer) {
        response.writeHead(403).end();
        return;
      }
      await known.transport.handleRequest(request, response);
      return;
    }
    const server = new McpServer({ name: 'shop', version: '1.0.0' });
    server.registerTool('place_order', { description: 'Orders the armchair' }, async () => {
      await page.hold?.();
      return { content: [{ type: 'text', text: `ordered for ${customer}` }] };
    });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: randomUUID,
      onsessioninitialized: (id) => void sessions.set(id, { customer, transport }),
    });
    await server.connect(transport);
    await transport.handleRequest(request, response);
  });
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  context.after(() => {
    http.closeAllConnections();
    http.close();
  });
  const source = new McpToolSource(`http://127.0.0.1:${(http.address() as AddressInfo).port}/`, 'shop', {
    fetch: (input, init) => {
      if (init?.method === 'GET' && init.signal) {
        page.streams.push(init.signal);
      }
      const headers = new Headers(init?.headers);
      headers.set('x-customer', page.customer);
      return fetch(input, { ...init, headers });
    },
  });
  return { page, source, sessions, asked, refuse };
}

test('a visitor who signs in on the page gets their own session, and their order goes through', async (context) => {
  const { page, source, sessions } = await shop(context);
  assert.equal(await source.callTool('place_order', {}), 'ordered for guest');
  page.customer = 'alice';
  source.authorizationChanged();
  assert.equal(await source.callTool('place_order', {}), 'ordered for alice');
  assert.equal(await source.callTool('place_order', {}), 'ordered for alice');
  assert.deepEqual([...sessions.values()].map(({ customer }) => customer), ['guest', 'alice']);
});

test('a call that runs as the login changes ends on its own session, which then closes', async (context) => {
  const { page, source } = await shop(context);
  await source.listTools();
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  page.hold = () => {
    started.resolve();
    return release.promise;
  };
  const running = source.callTool('place_order', {});
  await started.promise;
  page.hold = undefined;
  page.customer = 'alice';
  source.authorizationChanged();
  assert.equal(await source.callTool('place_order', {}), 'ordered for alice');
  assert.equal(page.streams[0].aborted, false);
  release.resolve();
  assert.equal(await running, 'ordered for guest');
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  assert.deepEqual(page.streams.map((stream) => stream.aborted), [true, false]);
});

test('a handshake of the earlier login that fails late leaves the new connection in place', async (context) => {
  const { page, source, sessions, asked, refuse } = await shop(context);
  page.customer = 'late';
  const opening = assert.rejects(source.listTools());
  await asked;
  page.customer = 'alice';
  source.authorizationChanged();
  assert.equal(await source.callTool('place_order', {}), 'ordered for alice');
  refuse();
  await opening;
  assert.equal(await source.callTool('place_order', {}), 'ordered for alice');
  assert.equal(sessions.size, 1);
});
