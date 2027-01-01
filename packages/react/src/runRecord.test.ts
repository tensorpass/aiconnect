// What became of each call in the conversation a run saves as it goes (runRecord.ts), so a page that loads again, or a
// run that stops, keeps it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatMessage, ToolCall } from '@tensorpass/aiconnect';
import { RunRecord } from './runRecord.ts';

const call = (id: string): ToolCall => ({ id, name: 'place_order', arguments: {} });

test('a run saves what became of each call, a block at once and a tool\'s answer with the next request', () => {
  let saved: ChatMessage[] = [];
  const record = new RunRecord({
    write: (_written, messages) => {
      saved = messages;
    },
    settle: () => {},
    unsettle: () => {},
  });
  const outcomes = () => saved.flatMap((message) => (
    message.role === 'tool' ? [[message.toolCallId, message.outcome]] : []));
  const [blocked, waits, ran, stopped] = ['blocked', 'waits', 'ran', 'stopped'].map(call);
  const answer: ChatMessage = { role: 'assistant', content: '', toolCalls: [blocked, waits, ran] };
  record.replied(answer);
  record.blocked(blocked, 'You did not name a book.');
  record.cosigning(waits, 'Dana');
  assert.deepEqual(outcomes(), [['blocked', 'blocked'], ['waits', undefined]]);
  record.started(ran);
  record.returned(ran, 'order 42 placed');
  const results = saved.filter((message) => message.role === 'tool');
  record.requested([answer, ...results.slice(0, 2), { ...results[2], outcome: 'completed' }]);
  record.replied({ role: 'assistant', content: '', toolCalls: [stopped] });
  record.started(stopped);
  record.interrupted();
  assert.deepEqual(outcomes(),
    [['blocked', 'blocked'], ['waits', undefined], ['ran', 'completed'], ['stopped', undefined]]);
});
