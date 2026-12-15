// LlamaIndex on the visitor's account: one tool call, then the answer, through the same fetch as the OpenAI SDK.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OpenAI as LlamaOpenAI } from '@llamaindex/openai';
import type { ToolCall } from '../types.ts';
import { scriptedWallet, textReply, toolReply } from './scriptedWallet.testing.ts';

const WEATHER_SCHEMA = { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] };
const weatherCall: ToolCall = { id: 'call_1', name: 'weather', arguments: { city: 'Paris' } };

test('LlamaIndex asks for a tool once, then takes the answer', async () => {
  const wallet = scriptedWallet(toolReply(weatherCall), textReply('Sunny in Paris'));
  const llm = new LlamaOpenAI({
    model: 'gpt-anything', apiKey: 'aiwallet', temperature: 0,
    additionalSessionOptions: { fetch: wallet.fetch, maxRetries: 0 },
  });
  const tools = [{ metadata: { name: 'weather', description: 'Weather', parameters: WEATHER_SCHEMA } }];
  const called = await llm.chat({ messages: [{ role: 'user', content: 'Weather in Paris?' }], tools });
  const [call] = called.message.options?.toolCall ?? [];
  assert.equal(call?.name, 'weather');
  assert.match(String(call?.input), /Paris/);
  const answered = await llm.chat({ messages: [{ role: 'user', content: 'Hello' }] });
  assert.equal(answered.message.content, 'Sunny in Paris');
  assert.equal(wallet.requests.length, 2);
  assert.equal(wallet.requests[0].tools?.[0].name, 'weather');
  assert.equal(wallet.requests[1].messages.some((message) => message.toolCalls?.length), false);
});
