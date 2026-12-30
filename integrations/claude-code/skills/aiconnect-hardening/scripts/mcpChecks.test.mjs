// The pen test of a tool whose argument may be null, against a server on this machine that accepts everything.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { runMcpChecks } from './mcpChecks.mjs';

const nullable = (schema) => ({ anyOf: [schema, { type: 'null' }], default: null });

// Runs the checks on one tool that accepts everything, and returns the failed ones and the arguments it received.
async function checkTool(t, properties) {
  const received = [];
  const results = {
    'tools/list': () => ({ tools: [{ name: 'read_page', inputSchema: { type: 'object', properties } }] }),
    'tools/call': (params) => received.push(params.arguments) && { content: [{ type: 'text', text: 'A page' }] },
  };
  const server = createServer(async (request, response) => {
    const { id, method, params } = JSON.parse((await request.toArray()).join(''));
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ jsonrpc: '2.0', id, result: results[method]?.(params) ?? {} }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const checks = await runMcpChecks({ url: `http://127.0.0.1:${server.address().port}`, policy: {}, burst: 0 });
  return { failed: checks.filter(({ ok }) => !ok).map(({ name }) => name), received };
}

test('a text that may be null is tested as a plain text is', async (t) => {
  const plain = await checkTool(t, { page: { type: 'string' } });
  assert.equal(plain.received.length, 5);
  assert.deepEqual(await checkTool(t, { page: nullable({ type: 'string' }) }), plain);
  assert.deepEqual(await checkTool(t, { page: { type: ['string', 'null'] } }), plain);
});

test('a plain text keeps the hostile values, and a nullable date needs no limit', async (t) => {
  const { failed, received } = await checkTool(t, {
    day: nullable({ type: 'string', format: 'date' }), page: nullable({ type: 'string', maxLength: 9 }),
    query: { type: 'string', maxLength: 200 },
  });
  assert.ok(received.every((args) => Object.keys(args).join() === 'query'));
  assert.deepEqual(failed, ['read_page with oversized is refused']);
});

test('an argument of two types stays untested, whichever type comes first', async (t) => {
  for (const type of [['string', 'number'], ['number', 'string'], ['integer', 'string', 'null']]) {
    assert.deepEqual(await checkTool(t, { page: { type } }), { failed: [], received: [] });
  }
});
