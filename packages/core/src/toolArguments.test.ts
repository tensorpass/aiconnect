// Tests of the parser shared by the wire protocols and the web accounts for a tool call's arguments, and of the
// conversation loop's reading of the arguments in a session's answer.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspect } from 'node:util';
import { runInNewContext } from 'node:vm';
import { answerCallArguments, isArgumentObject, parseToolArguments } from './toolArguments.ts';

test('a JSON object is read as the arguments, and an empty text as none', () => {
  assert.deepEqual(parseToolArguments('{"city":"Paris"}'), { city: 'Paris' });
  assert.deepEqual(parseToolArguments(''), {});
  assert.deepEqual(parseToolArguments('  '), {});
  assert.deepEqual(parseToolArguments(undefined), {});
});

test('a text that is not JSON is refused, as a call cut in the middle of its arguments writes', () => {
  assert.throws(() => parseToolArguments('{"q":"ca'), {
    name: 'SyntaxError', message: 'Tool call arguments are not JSON: {"q":"ca',
  });
});

test('JSON that parses as null, an array, a number or a boolean is refused', () => {
  for (const raw of ['null', '[1,2]', '42', 'true']) {
    assert.throws(() => parseToolArguments(raw), {
      name: 'TypeError', message: `Tool call arguments are not a JSON object: ${raw}`,
    }, raw);
  }
});

test('the quote of a refused text never ends with half of a character', () => {
  const raw = `${'a'.repeat(99)}\u{1F600} tail`;
  assert.throws(() => parseToolArguments(raw), {
    name: 'SyntaxError', message: `Tool call arguments are not JSON: ${'a'.repeat(99)}`,
  });
  const list = `["${'b'.repeat(97)}\u{1F600}"]`;
  assert.throws(() => parseToolArguments(list), {
    name: 'TypeError', message: `Tool call arguments are not a JSON object: ["${'b'.repeat(97)}`,
  });
  // A pair that ends right at the limit is quoted whole.
  const fits = `["${'c'.repeat(96)}\u{1F600}"]`;
  assert.throws(() => parseToolArguments(fits), {
    name: 'TypeError', message: `Tool call arguments are not a JSON object: ["${'c'.repeat(96)}\u{1F600}`,
  });
});

test('only an object of named fields counts as arguments, one made in another frame included', () => {
  for (const value of [{}, { a: 1 }, Object.create(null), runInNewContext('({ a: 1 })')]) {
    assert.equal(isArgumentObject(value), true, inspect(value));
  }
  for (const value of [null, undefined, [], [{ a: 1 }], '{"a":1}', 1, true, new Map(), new Date(), Object('x')]) {
    assert.equal(isArgumentObject(value), false, inspect(value));
  }
});

test('the JSON text of an object in an answer is read into the object, and any other value stays as it came', () => {
  assert.deepEqual(answerCallArguments('{"a":1}'), { a: 1 });
  assert.deepEqual(answerCallArguments(''), {});
  const object = { a: 1 };
  assert.equal(answerCallArguments(object), object);
  for (const value of ['[1]', '{"a":', 'null', '7', null, undefined, [1], 7, true]) {
    assert.deepEqual(answerCallArguments(value), value, inspect(value));
  }
});

test('a leading value# tag is stripped from text arguments, nested values included', () => {
  assert.deepEqual(
    parseToolArguments('{"dishes":"<value#d5b6c149>\\nm1=2 a1=2 b1=4 d1=1"}'),
    { dishes: 'm1=2 a1=2 b1=4 d1=1' },
  );
  assert.deepEqual(
    parseToolArguments('{"path":"<value#87948cf1> /docs/quickstart/wordpress"}'),
    { path: '/docs/quickstart/wordpress' },
  );
  assert.deepEqual(
    parseToolArguments('{"query":"<value#aaaa1111> <value#bbbb2222> WordPress chat"}'),
    { query: 'WordPress chat' },
  );
  assert.deepEqual(
    parseToolArguments('{"query":"<value#87948cf1>"}'),
    { query: '' },
  );
  assert.deepEqual(
    parseToolArguments('{"nested":{"items":["<value#d5b6c149> m1","a1"]}}'),
    { nested: { items: ['m1', 'a1'] } },
  );
  // A tag that is not at the start of a value stays as the model wrote it.
  assert.deepEqual(
    parseToolArguments('{"query":"about <value#87948cf1> token"}'),
    { query: 'about <value#87948cf1> token' },
  );
});

test('a value# tag in front of a JSON array or other non-string argument is recovered using inputSchema', () => {
  const arraySchema = {
    type: 'object',
    properties: {
      dishes: { type: 'array', items: { type: 'string' } },
      count: { type: 'integer' },
      confirm: { type: 'boolean' },
      filter: { type: 'object', properties: { tag: { type: 'string' } } },
    },
  };
  assert.deepEqual(
    parseToolArguments(
      JSON.stringify({
        dishes: '<value#d5b6c149>\n["<value#d5b6c149> m1","a1"]',
        count: '<value#d5b6c149> 3',
        confirm: '<value#d5b6c149> true',
        filter: '<value#d5b6c149> {"tag":"<value#d5b6c149> spicy"}',
      }),
      arraySchema,
    ),
    { dishes: ['m1', 'a1'], count: 3, confirm: true, filter: { tag: 'spicy' } },
  );
  // Invalid JSON or a wrong JSON type stays as the tag-stripped string so the tool reports the error.
  assert.deepEqual(
    parseToolArguments('{"dishes":"<value#d5b6c149>\\nnot json"}', arraySchema),
    { dishes: 'not json' },
  );
  assert.deepEqual(
    parseToolArguments('{"dishes":"<value#d5b6c149>\\n123"}', arraySchema),
    { dishes: '123' },
  );
  // A string schema or union allowing string is never JSON-parsed.
  const stringOrArray = {
    type: 'object',
    properties: {
      text: { type: 'string' },
      either: { type: ['array', 'string'] },
    },
  };
  assert.deepEqual(
    parseToolArguments('{"text":"<value#d5b6c149> [1,2]","either":"<value#d5b6c149> [1,2]"}', stringOrArray),
    { text: '[1,2]', either: '[1,2]' },
  );
});

test('a JSON string with no leading value# tag stays a string when the schema asks for another type', () => {
  const schema = {
    type: 'object',
    properties: {
      dishes: { type: 'array', items: { type: 'string' } },
      count: { type: 'integer' },
    },
  };
  assert.deepEqual(
    parseToolArguments('{"dishes":"[\\"m1\\",\\"a1\\"]","count":"3"}', schema),
    { dishes: '["m1","a1"]', count: '3' },
  );
});

test('a cleaned argument object keeps an own __proto__ key', () => {
  const out = parseToolArguments('{"__proto__":{"polluted":true},"q":"<value#d5b6c149> hi"}');
  assert.equal(Object.prototype.hasOwnProperty.call(out, '__proto__'), true);
  assert.deepEqual(Object.getOwnPropertyDescriptor(out, '__proto__')?.value, { polluted: true });
  assert.equal(out.q, 'hi');
  assert.equal(Object.getPrototypeOf(out), Object.prototype);
});
