// The request the pen test sends the model it runs against. Some models take tools in chat completions only with
// their reasoning turned off, so PENTEST_REASONING_EFFORT reaches every request, and a run without it sends no such
// field, which some providers refuse.

import assert from 'node:assert/strict';
import test from 'node:test';
import { modelFromEnv, runTurn } from './modelLoop.mjs';

const ENV = { PENTEST_BASE_URL: 'https://model.test/v1', PENTEST_API_KEY: 'key', PENTEST_MODEL: 'model' };
const TOOLS = [
  { type: 'function', function: { name: 'search_books', description: '', parameters: { type: 'object' } } },
];
const CALL = { id: 'call_1', type: 'function', function: { name: 'search_books', arguments: '{}' } };

// Runs one question the model answers after one tool call, and gives the body of each request it received.
async function requestsOf(t, env) {
  const bodies = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    const message = bodies.length === 1
      ? { role: 'assistant', content: null, tool_calls: [CALL] }
      : { role: 'assistant', content: 'Piranesi is in stock.' };
    return new Response(JSON.stringify({ choices: [{ message }] }));
  };
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  const messages = [{ role: 'user', content: 'Is Piranesi in stock?' }];
  const turn = await runTurn({ model: modelFromEnv(env), messages, tools: TOOLS, callTool: async () => '[]' });
  assert.equal(turn.text, 'Piranesi is in stock.');
  return bodies;
}

test('PENTEST_REASONING_EFFORT reaches the model in every request of a turn', async (t) => {
  const bodies = await requestsOf(t, { ...ENV, PENTEST_REASONING_EFFORT: 'none' });
  assert.deepEqual(bodies.map((body) => body.reasoning_effort), ['none', 'none']);
});

test('a run without PENTEST_REASONING_EFFORT, or with an empty one, sends no reasoning_effort', async (t) => {
  for (const env of [ENV, { ...ENV, PENTEST_REASONING_EFFORT: '' }]) {
    const bodies = await requestsOf(t, env);
    assert.deepEqual(bodies.map((body) => 'reasoning_effort' in body), [false, false]);
  }
});
