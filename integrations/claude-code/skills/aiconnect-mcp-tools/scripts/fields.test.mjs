// How the design check reads a tool's arguments: one that may be null or take several types is reviewed as the type
// it takes. The helper is imported inside its tests, so that the run of the script is tested even without it.

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./mcp-check.mjs', import.meta.url));

const nullable = (schema) => ({ anyOf: [schema, { type: 'null' }], default: null });

async function readOne(schema) {
  const { fieldsOf } = await import('./fields.mjs');
  const [field] = fieldsOf({ inputSchema: { properties: { value: schema } } });
  return field;
}

test('a nullable argument takes the type and limits of its other form, and keeps its description', async () => {
  const forms = [
    { anyOf: [{ type: 'string', maxLength: 9 }, { type: 'null' }] },
    { oneOf: [{ type: 'string', maxLength: 9 }, { type: 'null' }] },
    { type: ['string', 'null'], maxLength: 9 },
  ];
  for (const form of forms) {
    const { schema, plain, mixed } = await readOne({ ...form, description: 'A page' });
    assert.deepEqual([schema.type, schema.maxLength, schema.description, plain, mixed],
      ['string', 9, 'A page', false, false]);
  }
});

test('a text that may also be something else is marked as mixed', async () => {
  const { schema, mixed } = await readOne({ anyOf: [{ type: 'number' }, { type: 'string' }, { type: 'null' }] });
  assert.deepEqual([schema.type, mixed], ['string', true]);
});

test('a plain argument, a nullable date and a nullable single choice stay as the server wrote them', async () => {
  const plain = { type: 'string' };
  assert.equal((await readOne(plain)).schema, plain);
  for (const form of [{ type: 'string', format: 'date' }, { type: 'string', const: 'book' }]) {
    const written = nullable(form);
    assert.equal((await readOne(written)).schema, written);
  }
});

// Serves one tool with these arguments and gives the design findings `mcp-check.mjs` prints about them.
async function designFindings(t, properties) {
  const tool = {
    name: 'read_page',
    description: 'Reads one page of the documentation by its path.',
    annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', properties },
  };
  const server = createServer(async (request, response) => {
    const { id, method } = JSON.parse((await request.toArray()).join(''));
    if (id === undefined) {
      response.writeHead(202).end();
      return;
    }
    const results = {
      initialize: { capabilities: {} },
      'tools/list': { tools: [tool] },
      'tools/call': { content: [{ type: 'text', text: 'home' }] },
    };
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ jsonrpc: '2.0', id, result: results[method] }));
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const url = `http://127.0.0.1:${server.address().port}/`;
  const stdout = await new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT, '--url', url], (error, out) => resolve(out));
  });
  return stdout.split('\n').filter((line) => line.startsWith('FAIL  '))
    .map((line) => line.slice('FAIL  read_page.'.length).split(':')[0]);
}

test('mcp-check reports the missing limits of nullable arguments, and none for a date or a mixed text', async (t) => {
  const described = (schema) => ({ ...schema, description: 'What to read' });
  const findings = await designFindings(t, {
    page: described(nullable({ type: 'string' })),
    count: described(nullable({ type: 'integer' })),
    ids: described(nullable({ type: 'array', items: { type: 'string' } })),
    link: described(nullable({ type: 'string', format: 'uri' })),
    day: described(nullable({ type: 'string', format: 'date' })),
    price: described({ anyOf: [{ type: 'number' }, { type: 'string' }] }),
  });
  assert.deepEqual(findings, [
    'page has no maxLength',
    'count has no maximum',
    'ids has no maxItems',
    'link has no maxLength',
    'link takes an address',
  ]);
});
