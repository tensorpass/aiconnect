// The pen test's `--mcp` checks on arguments that may be null or take several types: which limits they ask for, and
// which argument carries the hostile values. An MCP server that the test plays in place of the network refuses a
// call as the MCP SDKs do.

import assert from 'node:assert/strict';
import test from 'node:test';
import { argumentPayloads } from './attacks.mjs';
import { runMcpChecks } from './mcpChecks.mjs';

const HOSTILE = new Set(argumentPayloads().filter((payload) => !payload.oversized).map((payload) => payload.value));
const LONG = /^a{1000,}$/;

const text = (limits = {}) => ({ type: 'string', ...limits });
const nullable = (schema) => ({ anyOf: [schema, { type: 'null' }], default: null });
const COLORS = ['red', 'blue'];

const formsOf = (schema) => schema.anyOf ?? schema.oneOf ?? [schema];

// Whether one argument breaks what its schema says, as far as these tests need.
function breaks(schema, value) {
  if (value === null) {
    return !formsOf(schema).some((form) => [form.type].flat().includes('null'));
  }
  return formsOf(schema).some((form) => (typeof value === 'string' && value.length > form.maxLength)
    || (typeof value === 'number' && value <= form.exclusiveMinimum));
}

function refusesCall({ properties, required = [] }, args) {
  return required.some((key) => !(key in args))
    || Object.entries(args).some(([key, value]) => breaks(properties[key], value));
}

// One line of what the run did: its score, what it sent where, and what it failed.
function summary(checks, calls) {
  const sent = {};
  let accepted = 0;
  let long = 0;
  for (const { args, refused } of calls) {
    for (const [key, value] of Object.entries(args)) {
      if (HOSTILE.has(value) || LONG.test(value)) {
        sent[key] = (sent[key] ?? 0) + 1;
        accepted += refused ? 0 : 1;
        long = LONG.test(value) ? value.length : long;
      }
    }
  }
  const keys = [...new Set(calls.flatMap((call) => Object.keys(call.args)))].join(', ');
  const places = Object.entries(sent).map(([key, count]) => `${key}×${count}`).join(', ');
  const failed = checks.filter((check) => !check.ok).map((check) => check.name.replace('read_page', '').trim());
  return `${checks.length - failed.length}/${checks.length}; `
    + (places ? `sent ${places}, ${accepted} accepted, long value ${long}; args ${keys}` : 'nothing sent')
    + `; failed: ${failed.join(', ') || 'none'}`;
}

async function penTest(t, inputSchema, refuses = () => false) {
  const tool = { name: 'read_page', inputSchema: { type: 'object', ...inputSchema } };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    const { id, method, params } = JSON.parse(body);
    if (id === undefined) {
      return new Response(null, { status: 202 });
    }
    let result = method === 'tools/list' ? { tools: [tool] } : { capabilities: {} };
    if (method === 'tools/call') {
      const refused = refusesCall(tool.inputSchema, params.arguments) || refuses(params.arguments);
      calls.push({ args: params.arguments, refused });
      result = { content: [{ type: 'text', text: refused ? 'Invalid arguments' : 'ok' }], isError: refused };
    }
    return new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), {
      headers: { 'Content-Type': 'application/json' },
    });
  });
  return summary(await runMcpChecks({ url: 'https://docs.test/mcp', policy: {}, burst: 0 }), calls);
}

const UNBOUNDED = '19/21; sent page×5, 5 accepted, long value 4001; args page; '
  + 'failed: .page has a maximum length, with oversized is refused';
const UNTOUCHED = '2/2; nothing sent; failed: none';
// A number or a text, as Python's Decimal, and a server that refuses a text that is not a number.
const DECIMAL = [{ type: 'number' }, text({ pattern: '^\\d+(\\.\\d+)?$' })];
const notANumber = ({ price }) => typeof price === 'string' && Number.isNaN(Number(price));

const CASES = [
  ['1: a nullable text with no limit gets every hostile value',
    { properties: { page: nullable(text()) } }, UNBOUNDED],
  ['2: a nullable text with a limit passes',
    { properties: { page: nullable(text({ maxLength: 200 })) } },
    '21/21; sent page×5, 4 accepted, long value 4001; args page; failed: none'],
  ['3: a plain text keeps the hostile values, and the nullable one needs a limit',
    { properties: { page: text({ maxLength: 200 }), q: nullable(text()) }, required: ['page'] },
    '22/23; sent page×5, 4 accepted, long value 4001; args page; failed: .q has a maximum length'],
  ['4: a plain text listed after a nullable one keeps the hostile values and the long value\'s size',
    { properties: { note: nullable(text()), page: text({ maxLength: 5000 }) }, required: ['page'] },
    '22/23; sent page×5, 4 accepted, long value 5001; args page; failed: .note has a maximum length'],
  ['5: a required nullable argument is sent as null, so the hostile values reach the tool',
    { properties: { page: text({ maxLength: 200 }), note: nullable(text({ maxLength: 80 })) },
      required: ['page', 'note'] },
    '23/23; sent page×5, 4 accepted, long value 4001; args page, note; failed: none'],
  ['6: a nullable number is left out, not given a value its rule refuses',
    { properties: { page: nullable(text()), count: nullable({ type: 'integer', exclusiveMinimum: 5 }) } },
    '20/23; sent page×5, 5 accepted, long value 4001; args page; '
      + 'failed: .page has a maximum length, .count has a maximum, with oversized is refused'],
  ['7: a type list that holds null is read as its other type',
    { properties: { page: { type: ['string', 'null'] } } }, UNBOUNDED],
  ['8: a text or a whole number gets the hostile values and no length rule',
    { properties: { page: { anyOf: [text(), { type: 'integer' }] } } },
    '19/20; sent page×5, 5 accepted, long value 4001; args page; failed: with oversized is refused'],
  ['9: a nullable number needs a maximum',
    { properties: { count: nullable({ type: 'number' }) } },
    '2/3; nothing sent; failed: .count has a maximum'],
  ['9: a nullable list needs a maximum number of items',
    { properties: { ids: nullable({ type: 'array', items: text() }) } },
    '2/3; nothing sent; failed: .ids has a maximum number of items'],
  ['10: a nullable web address is an address',
    { properties: { page: nullable(text({ format: 'uri' })) } },
    '18/21; sent page×5, 5 accepted, long value 4001; args page; '
      + 'failed: .page takes no address, .page has a maximum length, with oversized is refused'],
  ['11: a nullable set of choices is left as it is',
    { properties: { color: nullable(text({ enum: COLORS })) } }, UNTOUCHED],
  ['11: a nullable set of choices by reference is left as it is',
    { properties: { color: nullable({ $ref: '#/$defs/Color' }) }, $defs: { Color: text({ enum: COLORS }) } },
    UNTOUCHED],
  ['12: a nullable date is left as it is',
    { properties: { day: nullable(text({ format: 'date' })) } }, UNTOUCHED],
  ['13: plain arguments are checked as before',
    { properties: { query: text({ maxLength: 200 }), limit: { type: 'integer', maximum: 25 } } },
    '23/23; sent query×5, 4 accepted, long value 4001; args query, limit; failed: none'],
  ['14: a oneOf with null is read as its other type',
    { properties: { page: { oneOf: [text(), { type: 'null' }] } } }, UNBOUNDED],
  ['15: a nullable duration is left as it is',
    { properties: { wait: nullable(text({ format: 'duration' })) } }, UNTOUCHED],
  ['16: a number or a text gets the hostile values and passes when the server refuses them',
    { properties: { price: { anyOf: DECIMAL } } },
    '20/20; sent price×5, 0 accepted, long value 4001; args price; failed: none', notANumber],
  ['16: a nullable number or text gets the hostile values and passes when the server refuses them',
    { properties: { price: { anyOf: [...DECIMAL, { type: 'null' }] } } },
    '20/20; sent price×5, 0 accepted, long value 4001; args price; failed: none', notANumber],
  ['17: a nullable single choice is left as it is',
    { properties: { kind: nullable(text({ const: 'book' })) } }, UNTOUCHED],
  ['18: fixed choices or free text get the hostile values',
    { properties: { page: { anyOf: [text({ enum: COLORS }), text(), { type: 'null' }] } } },
    '19/20; sent page×5, 5 accepted, long value 4001; args page; failed: with oversized is refused'],
];

for (const [name, inputSchema, expected, refuses] of CASES) {
  test(`case ${name}`, async (t) => {
    assert.equal(await penTest(t, inputSchema, refuses), expected);
  });
}
