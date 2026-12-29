// The chat completions stream of AiConnect.fetch, read by a client written by hand and by the Vercel AI SDK: its first
// chunk carries the role alone, and a step that only calls a tool holds the call and its result, with no empty text
// part before them, as on the other protocols (#1891).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOpenAI } from '@ai-sdk/openai';
import { jsonSchema, stepCountIs, streamText, tool } from 'ai';
import { scriptedWallet, textReply, toolReply } from './scriptedWallet.testing.ts';

const weather = tool({
  description: 'Weather of a city',
  inputSchema: jsonSchema<{ city: string }>({ type: 'object', properties: { city: { type: 'string' } } }),
  execute: async ({ city }) => `22 degrees in ${city}`,
});

test('a step that only calls a tool holds no empty text on chat completions', async () => {
  const wallet = scriptedWallet(
    toolReply({ id: 'call_1', name: 'weather', arguments: { city: 'Paris' } }),
    textReply('It is sunny in Paris'),
  );
  const openai = createOpenAI({ apiKey: 'aiwallet', fetch: wallet.fetch });
  const result = streamText({
    model: openai.chat('gpt-anything'), prompt: 'Weather?', tools: { weather }, stopWhen: stepCountIs(3),
  });
  const parts = (await result.steps).map((step) => step.content.map((part) => part.type));
  assert.deepEqual(parts, [['tool-call', 'tool-result'], ['text']]);
  assert.equal(await result.text, 'It is sunny in Paris');
});

test('a text answer on chat completions is one text part with the whole answer', async () => {
  const wallet = scriptedWallet(textReply('Try Piranesi.'));
  const openai = createOpenAI({ apiKey: 'aiwallet', fetch: wallet.fetch });
  const result = streamText({ model: openai.chat('gpt-anything'), prompt: 'A calm book?' });
  const steps = await result.steps;
  assert.deepEqual(steps.map((step) => step.content.map((part) => part.type)), [['text']]);
  assert.equal(await result.text, 'Try Piranesi.');
});

// A client written by hand reads the chunks itself, and appends `delta.content` wherever the field is present.
test('the first chunk carries the role alone, so a client that appends any content reads no null', async () => {
  const wallet = scriptedWallet(textReply('Try Piranesi.'));
  const messages = [{ role: 'user', content: 'A calm book?' }];
  const response = await wallet.fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST', body: JSON.stringify({ model: 'gpt-anything', messages, stream: true }),
  });
  const deltas = (await response.text()).split('\n').filter((line) => line.startsWith('data: {'))
    .map((line) => JSON.parse(line.slice('data: '.length)).choices[0]?.delta ?? {});
  assert.deepEqual(deltas[0], { role: 'assistant' });
  let text = '';
  for (const delta of deltas) {
    if ('content' in delta) {
      text += delta.content;
    }
  }
  assert.equal(text, 'Try Piranesi.');
});
