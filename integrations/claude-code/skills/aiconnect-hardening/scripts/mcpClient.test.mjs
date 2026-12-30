// The pen test reads a tool result as the model reads it. The official Python SDK sends a tool typed `-> list[dict]`
// as text blocks and again as structuredContent.result: 1.x with no block for an empty list, 2.x with the block [].
// The copy that only repeats the blocks stays out, as packages/core/src/mcpToolResult.ts leaves it out for the model.

import assert from 'node:assert/strict';
import test from 'node:test';
import { resultText } from './mcpClient.mjs';

test('the empty list of a typed Python tool reads as the model reads it', () => {
  assert.equal(resultText({ content: [], structuredContent: { result: [] } }), '{"result":[]}');
  assert.equal(resultText({ content: [{ type: 'text', text: '[]' }], structuredContent: { result: [] } }), '[]');
});

test('a list with one book reads as its block, with no repeated copy', () => {
  const result = {
    content: [{ type: 'text', text: '{"title":"Gilead"}' }], structuredContent: { result: [{ title: 'Gilead' }] },
  };
  assert.equal(resultText(result), '{"title":"Gilead"}');
});

test('structured content that adds to the blocks stays beside them', () => {
  const result = { content: [{ type: 'text', text: 'Two books' }], structuredContent: { count: 2 } };
  assert.equal(resultText(result), '{"content":["Two books"],"structuredContent":{"count":2}}');
});
