// askWallet at its edge: an answer the wallet gives in one piece, with no text before its result, still streams its
// text to an SDK in each protocol.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import { scriptedWallet } from './scriptedWallet.testing.ts';
import type { Reply } from './scriptedWallet.testing.ts';
import type { ProviderSession } from '../types.ts';
import { askWallet } from './walletAnswer.ts';

const TEXT = 'Piranesi is a calm book.';

// The wallet names who answers, then gives the whole result without calling onText.
const inOnePiece = (): Reply => ({
  response: { message: { role: 'assistant', content: TEXT }, finishReason: 'stop', model: 'claude-sonnet-5-5' },
});

test('an answer given in one piece streams its text in each protocol', async () => {
  const wallet = scriptedWallet(inOnePiece(), inOnePiece(), inOnePiece(), inOnePiece());
  const openai = new OpenAI({ apiKey: 'aiwallet', fetch: wallet.fetch, maxRetries: 0 });
  const anthropic = new Anthropic({ apiKey: 'aiwallet', fetch: wallet.fetch, maxRetries: 0 });
  const google = new GoogleGenAI({ apiKey: 'aiwallet', httpOptions: { fetch: wallet.fetch } });
  const messages = [{ role: 'user' as const, content: 'A calm book' }];

  let chat = '';
  for await (const chunk of await openai.chat.completions.create({ model: 'x', messages, stream: true })) {
    chat += chunk.choices[0]?.delta.content ?? '';
  }
  let responses = '';
  for await (const event of await openai.responses.create({ model: 'x', input: messages, stream: true })) {
    responses += event.type === 'response.output_text.delta' ? event.delta : '';
  }
  let claude = '';
  const stream = anthropic.messages.stream({ model: 'x', max_tokens: 100, messages });
  stream.on('text', (delta) => {
    claude += delta;
  });
  await stream.finalMessage();
  let gemini = '';
  for await (const chunk of await google.models.generateContentStream({ model: 'x', contents: 'A calm book' })) {
    gemini += chunk.text ?? '';
  }

  assert.deepEqual([chat, responses, claude, gemini], [TEXT, TEXT, TEXT, TEXT]);
});

// A session that names who answers, streams its deltas, then returns its final text, as a local provider does whose
// result holds more than it streamed.
function streamingSession(deltas: string[], content: string): ProviderSession {
  return {
    providerId: 'local',
    model: 'local-model',
    chat: async (request) => {
      request.onStart?.({ providerName: 'Local', model: 'local-model' });
      deltas.forEach((delta) => request.onText?.(delta));
      return { message: { role: 'assistant', content }, finishReason: 'stop', model: 'local-model' };
    },
  };
}

// Every text a protocol reads from the answer, in order, once the answer settled.
async function textsOf(deltas: string[], content: string): Promise<string[]> {
  const answer = askWallet(streamingSession(deltas, content), { messages: [{ role: 'user', content: 'Count' }] });
  const texts: string[] = [];
  for await (const text of answer.texts()) {
    texts.push(text);
  }
  await answer.result;
  return texts;
}

test('a final text that goes on from the streamed text yields only what it adds', async () => {
  assert.deepEqual(await textsOf(['one', ' two'], 'one two three'), ['one', ' two', ' three']);
});

test('a final text equal to the streamed text yields nothing more', async () => {
  assert.deepEqual(await textsOf(['one', ' two'], 'one two'), ['one', ' two']);
});

// What streamed cannot be taken back, and the whole final text after it would repeat it.
test('a final text that revises the streamed text repeats none of it', async () => {
  assert.deepEqual(await textsOf(['one', ' two'], 'one 2'), ['one', ' two']);
  assert.deepEqual(await textsOf(['one', ' two'], 'one 2 three'), ['one', ' two']);
});

test('a streamed answer whose result holds more than it streamed reaches the OpenAI SDK whole', async () => {
  const longer: Reply = {
    texts: ['one', ' two'],
    response: { message: { role: 'assistant', content: 'one two three' }, finishReason: 'stop', model: 'm' },
  };
  const openai = new OpenAI({ apiKey: 'aiwallet', fetch: scriptedWallet(longer).fetch, maxRetries: 0 });
  const messages = [{ role: 'user' as const, content: 'Count' }];

  let chat = '';
  for await (const chunk of await openai.chat.completions.create({ model: 'x', messages, stream: true })) {
    chat += chunk.choices[0]?.delta.content ?? '';
  }

  assert.equal(chat, 'one two three');
});

// A wallet outside this page may send a result with no text at all; the answer still ends.
test('a result that holds no text ends the answer', { timeout: 2_000 }, async () => {
  const session = {
    providerId: 'local',
    model: 'local-model',
    chat: async () => ({ message: { role: 'assistant' }, finishReason: 'stop', model: 'local-model' }),
  } as unknown as ProviderSession;
  const answer = askWallet(session, { messages: [{ role: 'user', content: 'Count' }] });
  const texts: string[] = [];
  for await (const text of answer.texts()) {
    texts.push(text);
  }
  assert.deepEqual(texts, []);
});
