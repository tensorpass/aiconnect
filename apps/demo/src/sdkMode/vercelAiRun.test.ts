// `runVercelAi` against the installed AI SDK, with the wallet's fetch returning scripted Responses
// API events. Nothing here calls the network. The step on each tool call is the one `onStepStart` recorded.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AiConnect } from '@tensorpass/aiconnect';
import { searchBooks } from '../bookCatalog.ts';
import { runVercelAi } from './vercelAiRun.ts';

const completed = { type: 'response.completed', response: {} };

function eventStream(events: unknown[]): string {
  return `${events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')}data: [DONE]\n\n`;
}

function functionCall(index: number, id: string, mood: string): unknown[] {
  const item = {
    type: 'function_call', id: `item-${id}`, call_id: id, name: 'search_books', arguments: JSON.stringify({ mood }),
  };
  return [
    { type: 'response.output_item.added', output_index: index, item: { ...item, arguments: '' } },
    { type: 'response.output_item.done', output_index: index, item: { ...item, status: 'completed' } },
  ];
}

const answer = [
  { type: 'response.output_item.added', output_index: 0, item: { type: 'message', id: 'msg' } },
  { type: 'response.output_text.delta', item_id: 'msg', output_index: 0, delta: 'Done.' },
  { type: 'response.output_item.done', output_index: 0, item: { type: 'message', id: 'msg' } },
  completed,
];

const scripts = [
  [...functionCall(0, 'a', 'dreamy'), ...functionCall(1, 'b', 'calm'), completed],
  [...functionCall(0, 'c', 'cosy'), completed],
  answer,
];

function books(mood: string): string {
  const found = searchBooks({ mood });
  return 'books' in found ? JSON.stringify(found.books) : found.error;
}

// Call ids that shared a model step, in id order. Parallel calls need not finish in stream order.
function stepsOf(calls: { id: string; step?: number }[]): Map<number | undefined, string[]> {
  const grouped = new Map<number | undefined, string[]>();
  for (const call of calls) {
    grouped.set(call.step, [...grouped.get(call.step) ?? [], call.id].sort());
  }
  return grouped;
}

test('parallel tool calls share the model step, and the next response gets the next step', async () => {
  let sent = 0;
  const calls: { id: string; step?: number }[] = [];
  const results: { id: string; result: string }[] = [];
  let text = '';
  const fetch = async () => new Response(eventStream(scripts[sent++] ?? [completed]), {
    status: 200, headers: { 'Content-Type': 'text/event-stream' },
  });
  await runVercelAi({
    aiconnect: { sdkOptions: { apiKey: 'test' }, fetch } as unknown as AiConnect,
    system: 'Be brief.',
    history: [],
    question: 'A short book',
    signal: new AbortController().signal,
    onText: (delta) => {
      text += delta;
    },
    onToolCall: (call, step) => {
      calls.push({ id: call.id, step });
    },
    onToolResult: (call, result) => {
      results.push({ id: call.id, result });
    },
  });
  assert.equal(sent, 3);
  assert.equal(calls.length, 3);
  const steps = stepsOf(calls);
  assert.deepEqual(steps.get(0), ['a', 'b']);
  assert.deepEqual(steps.get(1), ['c']);
  assert.equal(steps.size, 2);
  assert.equal(results.length, 3);
  assert.deepEqual(Object.fromEntries(results.map(({ id, result }) => [id, result])), {
    a: books('dreamy'), b: books('calm'), c: books('cosy'),
  });
  assert.equal(text, 'Done.');
});
