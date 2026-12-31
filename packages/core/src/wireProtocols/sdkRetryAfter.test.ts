// The wait a web account's provider names in `Retry-After` when it refuses a call, as OpenRouter does on a 429 when
// waiting helps, read through AiConnect.fetch: the refusal keeps it, the fetch answers with it, and the OpenAI,
// Anthropic and Vercel AI SDKs decide when to try again.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import { createOpenAI } from '@ai-sdk/openai';
import { generateText } from 'ai';
import OpenAI from 'openai';
import { webSession } from '../webAccounts/openAiCompatibleSession.ts';
import { WalletRequestError } from '../walletProvider.ts';
import { scriptedWallet } from './scriptedWallet.testing.ts';
import { createWalletFetch } from './walletFetch.ts';

// OpenRouter's 429 for a rate limited model, with the wait it names.
const limited = (retryAfter: string) => () => new Response(
  JSON.stringify({ error: { message: 'Rate limit exceeded: free-models-per-min', code: 429 } }),
  { status: 429, headers: { 'content-type': 'application/json', 'retry-after': retryAfter } },
);

// An answer streamed as OpenRouter writes it.
const answered = (text: string) => () => new Response(
  [{ choices: [{ delta: { content: text } }] }, { choices: [{ delta: {}, finish_reason: 'stop' }] }]
    .map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n',
  { headers: { 'content-type': 'text/event-stream' } },
);

// A web account on OpenRouter whose provider answers each call with the next reply, the times of those calls, and the
// fetch an SDK reaches it through.
function account(...replies: (() => Response)[]) {
  const calls: number[] = [];
  const session = webSession({
    providerId: 'openrouter',
    providerName: 'OpenRouter',
    model: 'openrouter/auto',
    endpoint: 'https://openrouter.test/v1/chat/completions',
    credential: async () => ({ account: 'openrouter', key: 'key-1' }),
    renew: async () => null,
    onRefused: () => undefined,
    fetch: async () => {
      calls.push(performance.now());
      return replies.shift()!();
    },
  });
  const fetch = createWalletFetch(async () => ({ status: 'connected', providerName: 'OpenRouter', session }));
  return { calls, session, fetch };
}

const MESSAGES = [{ role: 'user' as const, content: 'Recommend a novel' }];

// The SDKs' own first wait is at most half a second, so a second call this long after the first followed the header.
const FOLLOWED_MS = 950;

test('a refusal keeps the wait of its Retry-After, in seconds or as a date, when it is at most a minute', async () => {
  const waitOf = async (header: string) => {
    const { session } = account(limited(header));
    const failure = await session.chat({ messages: MESSAGES }).catch((error: unknown) => error);
    assert.ok(failure instanceof WalletRequestError);
    return failure.retryAfter;
  };
  assert.equal(await waitOf('3'), 3);
  // A date has whole seconds, so it names a wait of 4 to 5 seconds, which reads as 5 or as 4 once it began.
  assert.ok([4, 5].includes(await waitOf(new Date(Date.now() + 5_000).toUTCString()) ?? 0));
  for (const header of ['3600', '0', 'soon']) {
    assert.equal(await waitOf(header), undefined, header);
  }
});

test('AiConnect.fetch answers a failure with the wait it carries in each protocol, and a wallet failure with none',
  async () => {
    const waiting = Object.assign(
      new WalletRequestError('OpenRouter: Rate limit exceeded', 429, undefined, 'account_limit'), { retryAfter: 2 },
    );
    const plain = new WalletRequestError('No account credit', 429, undefined, 'account_no_credit');
    const requests = [
      ['https://api.openai.com/v1/chat/completions', { model: 'x', messages: MESSAGES }],
      ['https://api.openai.com/v1/responses', { model: 'x', input: 'Recommend a novel' }],
      ['https://api.anthropic.com/v1/messages', { model: 'x', max_tokens: 100, messages: MESSAGES }],
      [
        'https://generativelanguage.googleapis.com/v1beta/models/x:generateContent',
        { contents: [{ role: 'user', parts: [{ text: 'Recommend a novel' }] }] },
      ],
    ] as const;
    for (const [url, body] of requests) {
      const wallet = scriptedWallet({ error: waiting }, { error: plain });
      const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
      const refused = await wallet.fetch(url, init);
      assert.equal(refused.status, 429, url);
      assert.equal(refused.headers.get('retry-after'), '2', url);
      assert.equal((await wallet.fetch(url, init)).headers.get('retry-after'), null, url);
    }
  });

test('the OpenAI SDK waits the second the account named before it tries again', async () => {
  const { calls, fetch } = account(limited('1'), answered('Try Piranesi.'));
  const completion = await new OpenAI({ apiKey: 'aiwallet', fetch }).chat.completions.create({
    model: 'x', messages: MESSAGES,
  });
  assert.equal(completion.choices[0].message.content, 'Try Piranesi.');
  assert.equal(calls.length, 2);
  assert.ok(calls[1] - calls[0] >= FOLLOWED_MS, `the SDK tried again after ${calls[1] - calls[0]} ms`);
});

test('the Anthropic SDK waits the second the account named before it tries again', async () => {
  const { calls, fetch } = account(limited('1'), answered('Try Piranesi.'));
  const message = await new Anthropic({ apiKey: 'aiwallet', fetch }).messages.create({
    model: 'x', max_tokens: 100, messages: MESSAGES,
  });
  assert.deepEqual(message.content.map((block) => block.type === 'text' && block.text), ['Try Piranesi.']);
  assert.equal(calls.length, 2);
  assert.ok(calls[1] - calls[0] >= FOLLOWED_MS, `the SDK tried again after ${calls[1] - calls[0]} ms`);
});

test('the Vercel AI SDK waits 59 seconds before it tries the account again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, fetch } = account(limited('59'), answered('Try Piranesi.'));
  const openai = createOpenAI({ apiKey: 'aiwallet', fetch });
  const answer = generateText({ model: openai.chat('x'), messages: MESSAGES, maxRetries: 1 });
  // Let the SDK schedule its retry before advancing the clock past its own two-second backoff.
  await new Promise(setImmediate);
  assert.equal(calls.length, 1);
  t.mock.timers.tick(58_999);
  await new Promise(setImmediate);
  assert.equal(calls.length, 1, 'the SDK retried before the 59 seconds elapsed');
  t.mock.timers.tick(1);
  await new Promise(setImmediate);
  assert.equal(calls.length, 2);
  assert.equal((await answer).text, 'Try Piranesi.');
});

test('AiConnect.fetch forwards a wait of exactly one minute and drops longer waits', async () => {
  for (const [seconds, expected] of [['60', '60'], ['61', null], ['3600', null]] as const) {
    const { fetch } = account(limited(seconds));
    const refused = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', body: JSON.stringify({ model: 'x', max_tokens: 100, messages: MESSAGES }),
    });
    assert.equal(refused.status, 429);
    assert.equal(refused.headers.get('retry-after'), expected, seconds);
  }
});
