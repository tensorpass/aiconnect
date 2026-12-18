import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { isToolError, McpToolSource } from '@tensorpass/aiconnect';
import { createHttpServer } from './server.mjs';

async function sourceFor(t, options) {
  const server = createHttpServer(options);
  server.listen(0, '127.0.0.1');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return new McpToolSource(`http://127.0.0.1:${address.port}/api/mcp`);
}

test('valid input returns a validated quote', async (t) => {
  const source = await sourceFor(t);
  const [tool] = await source.listTools();
  assert.equal(tool.name, 'quote_order');
  assert.deepEqual(tool.inputSchema.required, ['sku', 'quantity']);
  assert.equal(tool.inputSchema.additionalProperties, false);

  const result = await source.callTool('quote_order', { sku: 'notebook', quantity: 2 });
  assert.deepEqual(JSON.parse(result), {
    sku: 'notebook', quantity: 2, unitPriceCents: 250, totalCents: 500, currency: 'USD',
  });
});

test('malformed and out-of-range arguments return tool errors', async (t) => {
  const source = await sourceFor(t);
  const cases = [
    [{ sku: 'notebook' }, /quantity must be an integer/],
    [{ sku: 'unknown', quantity: 1 }, /sku must be notebook or pen/],
    [{ sku: 'pen', quantity: 0 }, /quantity must be an integer/],
    [{ sku: 'pen', quantity: 26 }, /quantity must be an integer/],
    [{ sku: 'pen', quantity: 1, discount: 100 }, /Only sku and quantity are allowed/],
  ];
  for (const [arguments_, message] of cases) {
    const result = await source.callTool('quote_order', arguments_);
    assert.ok(isToolError(result), String(result));
    assert.match(result, message);
  }
});

test('an invalid quote service result is rejected cleanly', async (t) => {
  const source = await sourceFor(t, {
    quote: () => ({ sku: 'notebook', quantity: 2, unitPriceCents: 250, totalCents: 499, currency: 'USD' }),
  });
  const result = await source.callTool('quote_order', { sku: 'notebook', quantity: 2 });
  assert.ok(isToolError(result), String(result));
  assert.match(result, /Quote service returned an invalid result/);
});
