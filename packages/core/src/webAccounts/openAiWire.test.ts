// The tool calls of a streamed answer as `AnswerAssembly` reads their deltas (openAiWire.ts). A call's name comes
// whole on its first delta, so a provider that repeats the id, the type and the name on every delta, as vLLM does
// (vllm-project/vllm#42696), gives one name, as OpenAI's own SDK reads it. On main at f45c26b, 27 December 2026, the
// name was joined from every delta, so "search" read as "searchsearchsearch", a tool the site does not offer. A
// delta with an id of its own at the number of an earlier call starts a call, so a provider that gives every call
// the same index, as OpenRouter's Qwen models give -1, keeps two calls, where their arguments were joined into a
// text the parser refused, and the answer failed.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnswerAssembly } from './openAiWire.ts';

type Delta = Record<string, unknown>;

// The calls the assembly reads from `deltas`, one chunk each, then a chunk that finishes on tool calls.
function callsOf(...deltas: Delta[]) {
  const assembly = new AnswerAssembly('m');
  for (const delta of deltas) {
    assembly.add({ choices: [{ delta: { tool_calls: [delta] } }] } as Parameters<AnswerAssembly['add']>[0]);
  }
  assembly.add({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] } as Parameters<AnswerAssembly['add']>[0]);
  return assembly.response().message.toolCalls;
}

test('a call whose every delta repeats its id, its type and its name keeps one name', () => {
  const piece = (args: string) => ({ index: 0, id: 'call_a', type: 'function',
    function: { name: 'search', arguments: args } });
  assert.deepEqual(callsOf(piece('{"q":'), piece('"calm"'), piece('}')),
    [{ id: 'call_a', name: 'search', arguments: { q: 'calm' } }]);
});

test('two whole calls at one index, each with its own id, stay two calls', () => {
  const whole = (id: string, q: string) => ({ index: -1, id, type: 'function',
    function: { name: 'search', arguments: JSON.stringify({ q }) } });
  assert.deepEqual(callsOf(whole('call_a', 'calm'), whole('call_b', 'quiet')), [
    { id: 'call_a', name: 'search', arguments: { q: 'calm' } },
    { id: 'call_b', name: 'search', arguments: { q: 'quiet' } },
  ]);
});

test('the deltas of a call that name it once, as OpenAI streams them, still read as one call', () => {
  assert.deepEqual(callsOf(
    { index: 0, id: 'call_a', type: 'function', function: { name: 'search', arguments: '' } },
    { index: 0, function: { arguments: '{"q":"ca' } },
    { index: 0, function: { arguments: 'lm"}' } },
    { index: 1, id: 'call_b', type: 'function', function: { name: 'order', arguments: '{}' } },
  ), [
    { id: 'call_a', name: 'search', arguments: { q: 'calm' } },
    { id: 'call_b', name: 'order', arguments: {} },
  ]);
});
