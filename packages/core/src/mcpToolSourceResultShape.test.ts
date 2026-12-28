// A tool whose result does not match the output schema its server lists (mcpToolSource.ts). The tool has done its work
// by the time the page reads the result, so the model reads what the tool returned: told that the tool failed, it may
// place the order again. The official McpServer lists a Zod object with `additionalProperties: false` and then sends
// the fields Zod ignored, so a handler that returns a whole row sends more than its schema names. A server written on
// the protocol itself checks nothing, so it may also list a schema and send text alone.

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { McpToolSource } from './mcpToolSource.ts';
import { isToolError } from './toolError.ts';
import { runConversation } from './toolLoop.ts';
import type { ProviderSession } from './types.ts';

const ORDER = { orderId: 'A1', total: 12 };

type OrderTool = () => Promise<CallToolResult>;

// The shop's server on the official McpServer, which checks a result with Zod before it sends it.
function checkedServer(placeOrder: OrderTool): McpServer {
  const server = new McpServer({ name: 'shop', version: '1.0.0' });
  server.registerTool('place_order', {
    description: 'Places an order', outputSchema: { orderId: z.string(), total: z.number() },
  }, placeOrder);
  return server;
}

// The shop's server on the protocol alone, which sends each result unchecked.
function uncheckedServer(placeOrder: OrderTool): Server {
  const server = new Server({ name: 'shop', version: '1.0.0' }, { capabilities: { tools: {} } });
  const outputSchema = { type: 'object' as const, properties: { orderId: { type: 'string' } }, required: ['orderId'] };
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [{ name: 'place_order', inputSchema: { type: 'object' as const }, outputSchema }],
  }));
  server.setRequestHandler(CallToolRequestSchema, placeOrder);
  return server;
}

// A shop whose tool `place_order` counts the orders it places and answers each with `result`.
async function shop(context: TestContext, result: CallToolResult, serverOf = checkedServer as
  (placeOrder: OrderTool) => McpServer | Server) {
  let placed = 0;
  const http = createServer(async (request, response) => {
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await serverOf(async () => {
      placed += 1;
      return result;
    }).connect(transport);
    await transport.handleRequest(request, response);
  });
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  context.after(() => {
    http.closeAllConnections();
    http.close();
  });
  const source = new McpToolSource(`http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`);
  return { source, placed: () => placed };
}

// A model that places one order, and places it again each time it reads that the tool failed, 3 times at most.
function orderingModel(): ProviderSession {
  let calls = 0;
  return {
    providerId: 'played',
    model: 'played',
    chat: async ({ messages }) => {
      const last = messages.at(-1)!;
      const failed = last.role === 'tool' && isToolError(String(last.content));
      if (calls === 0 || (failed && calls < 3)) {
        calls += 1;
        const toolCalls = [{ id: `order_${calls}`, name: 'place_order', arguments: {} }];
        return { message: { role: 'assistant', content: '', toolCalls }, finishReason: 'toolCalls', model: 'played' };
      }
      return { message: { role: 'assistant', content: 'Done.' }, finishReason: 'stop', model: 'played' };
    },
  };
}

// Asks for one order and gives the results the model read.
async function resultsOfOneOrder(source: McpToolSource): Promise<string[]> {
  const results: string[] = [];
  await runConversation({
    session: orderingModel(), tools: source, messages: [{ role: 'user', content: 'Order Piranesi' }],
    onToolResult: (_call, result) => results.push(result),
  });
  return results;
}

test('an order whose result holds one field more than its schema is placed once, and the model reads the order',
  async (context) => {
    const row = { ...ORDER, createdAt: '2026-12-28T10:00:00Z' };
    const { source, placed } = await shop(context, { content: [], structuredContent: row });
    const results = await resultsOfOneOrder(source);
    assert.equal(placed(), 1);
    assert.deepEqual(results, [JSON.stringify(row)]);
  });

test('an order whose result is text alone, though its tool lists a schema, is placed once', async (context) => {
  const text = 'Order A1 is placed';
  const { source, placed } = await shop(context, { content: [{ type: 'text', text }] }, uncheckedServer);
  const results = await resultsOfOneOrder(source);
  assert.equal(placed(), 1);
  assert.deepEqual(results, [text]);
});

test('a result the server marks as an error still reads as a tool error', async (context) => {
  const { source } = await shop(context, { content: [{ type: 'text', text: 'Out of stock' }], isError: true });
  await source.listTools();
  assert.equal(await source.callTool('place_order', {}), 'Tool error: Out of stock');
});
