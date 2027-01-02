// LlamaIndex history after the installed adapter rewrites it for chat completions. `toOpenAIMessage`
// is the method `OpenAI.chat` uses before `chat.completions.create`. Nothing here calls a model.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatTurn } from '@tensorpass/aiconnect-react';
import { OpenAI } from '@llamaindex/openai';
import { llamaMessages } from './llamaIndexRun.ts';

const SYSTEM = 'Be brief.';
const NEXT = 'What next?';
const LOOKUP = { id: 'a', name: 'lookup', arguments: { title: 'Piranesi' } };
const ORDER = { id: 'b', name: 'order', arguments: { title: 'Piranesi' } };

const turn = (question: string, answer: string, tools: ChatTurn['tools']): ChatTurn => ({
  question, answer, tools,
});

const call = (id: string, name: string) => ({
  id, type: 'function' as const, function: { name, arguments: '{"title":"Piranesi"}' },
});

function submitted(history: readonly ChatTurn[]) {
  return OpenAI.toOpenAIMessage(llamaMessages(SYSTEM, history, NEXT));
}

test('parallel tool calls are one assistant message, then one tool result per call', () => {
  const history = [turn('Both?', 'Checking.Done.', [
    { call: LOOKUP, result: 'one', answerBefore: 'Checking.'.length },
    { call: ORDER, result: 'two', answerBefore: 'Checking.'.length },
  ])];
  assert.deepEqual(submitted(history), [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: 'Both?' },
    { role: 'assistant', content: 'Checking.', tool_calls: [call('a', 'lookup'), call('b', 'order')] },
    { role: 'tool', tool_call_id: 'a', content: 'one' },
    { role: 'tool', tool_call_id: 'b', content: 'two' },
    { role: 'assistant', content: 'Done.' },
    { role: 'user', content: NEXT },
  ]);
});

test('sequential tool calls stay separate assistant messages, with the text before and after them', () => {
  const history = [turn('Order it', 'Checking.More.Done.', [
    { call: LOOKUP, result: 'one', answerBefore: 'Checking.'.length },
    { call: ORDER, result: 'two', answerBefore: 'Checking.More.'.length },
  ])];
  assert.deepEqual(submitted(history), [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: 'Order it' },
    { role: 'assistant', content: 'Checking.', tool_calls: [call('a', 'lookup')] },
    { role: 'tool', tool_call_id: 'a', content: 'one' },
    { role: 'assistant', content: 'More.', tool_calls: [call('b', 'order')] },
    { role: 'tool', tool_call_id: 'b', content: 'two' },
    { role: 'assistant', content: 'Done.' },
    { role: 'user', content: NEXT },
  ]);
});
