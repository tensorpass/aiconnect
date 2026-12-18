// AiConnect.fetch at its edge: a request the SDK stops before the visitor approves the site, a body or a field of
// the wrong shape, each answered in the protocol's own error before any connection, and an answer stopped in its
// middle, which the SDKs do not ask again on their own.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import type { ConnectedState } from '../connectionState.ts';
import type { ChatRequest, ProviderSession } from '../types.ts';
import { webSession } from '../webAccounts/openAiCompatibleSession.ts';
import { createWalletFetch } from './walletFetch.ts';

const CHAT_URL = 'https://api.openai.com/v1/chat/completions';

// A wallet that records the chats it is asked, and a site that connects once `approve` is called, as when the
// visitor approves the site in the wallet.
function approvingWallet() {
  const chats: ChatRequest[] = [];
  const session: ProviderSession = {
    providerId: 'aiwallet',
    model: '',
    chat: async (request) => {
      chats.push(request);
      request.onStart?.({ providerName: 'Claude', model: 'claude-haiku-5-5' });
      request.onText?.('Hello');
      return { message: { role: 'assistant', content: 'Hello' }, finishReason: 'stop', model: 'claude-haiku-5-5' };
    },
  };
  let approve: () => void = () => undefined;
  const connected = new Promise<ConnectedState>((resolve) => {
    approve = () => resolve({ status: 'connected', providerName: 'Claude', session });
  });
  return { chats, approve, fetch: createWalletFetch(() => connected) };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

for (const stream of [false, true]) {
  test(`a request stopped while the site connects asks the wallet nothing${stream ? ', streamed' : ''}`, async () => {
    const wallet = approvingWallet();
    const controller = new AbortController();
    const asked = wallet.fetch(CHAT_URL, {
      method: 'POST',
      signal: controller.signal,
      body: JSON.stringify({ model: 'x', stream, messages: [{ role: 'user', content: 'Hi' }] }),
    });
    await settle();
    controller.abort();
    wallet.approve();
    await assert.rejects(asked, (error) => (error as Error).name === 'AbortError');
    await settle();
    assert.equal(wallet.chats.length, 0);
  });
}

test('the SDK\'s stop before the visitor approves the site leaves no answer running in the wallet', async () => {
  const wallet = approvingWallet();
  const client = new OpenAI({ apiKey: 'aiwallet', fetch: wallet.fetch, maxRetries: 0 });
  const controller = new AbortController();
  const asked = client.chat.completions.create(
    { model: 'x', messages: [{ role: 'user', content: 'Hi' }] }, { signal: controller.signal },
  );
  await settle();
  controller.abort();
  wallet.approve();
  await assert.rejects(asked, OpenAI.APIUserAbortError);
  await settle();
  assert.equal(wallet.chats.length, 0);
});

test('a request stopped while the visitor has not approved the site rejects at once', async () => {
  const wallet = approvingWallet();
  const controller = new AbortController();
  const asked = wallet.fetch(CHAT_URL, {
    method: 'POST',
    signal: controller.signal,
    body: JSON.stringify({ model: 'x', messages: [{ role: 'user', content: 'Hi' }] }),
  });
  await settle();
  controller.abort();
  // The visitor never approves: the request settles on the abort alone.
  await assert.rejects(asked, (error) => (error as Error).name === 'AbortError');
  assert.equal(wallet.chats.length, 0);
});

const PROTOCOL_ENDPOINTS = [
  { name: 'chat completions', url: CHAT_URL, errorType: 'invalid_request_error' },
  { name: 'responses', url: 'https://api.openai.com/v1/responses', errorType: 'invalid_request_error' },
  { name: 'anthropic messages', url: 'https://api.anthropic.com/v1/messages', errorType: 'invalid_request_error' },
  {
    name: 'gemini',
    url: 'https://generativelanguage.googleapis.com/v1beta/models/g:generateContent',
    errorType: 'INVALID_ARGUMENT',
  },
] as const;

test('non-object JSON bodies answer 400 in each protocol error shape without connecting', async () => {
  let connected = 0;
  const walletFetch = createWalletFetch(async () => {
    connected += 1;
    throw new Error('should not connect');
  });
  for (const endpoint of PROTOCOL_ENDPOINTS) {
    for (const body of [null, [], 'hello', 42, true]) {
      const response = await walletFetch(endpoint.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 400, `${endpoint.name} with ${JSON.stringify(body)}`);
      const payload = await response.json() as { error: { type?: string; status?: string; message: string } };
      assert.equal(payload.error.type ?? payload.error.status, endpoint.errorType);
      assert.match(payload.error.message, /JSON object/);
    }
  }
  assert.equal(connected, 0);
});

// Each field a reader reads as a list of objects answers a 400 that names it when it holds anything else, where the
// reader threw a TypeError, a 500 the SDKs try again, or read a text as its characters.
test('a field of the wrong shape answers 400 naming the field, in each protocol, without connecting', async () => {
  let connected = 0;
  const walletFetch = createWalletFetch(async () => {
    connected += 1;
    throw new Error('should not connect');
  });
  const [chat, responses, messages, gemini] = PROTOCOL_ENDPOINTS;
  const call = { role: 'assistant', tool_calls: [{ id: 'a' }] };
  const cases: [typeof PROTOCOL_ENDPOINTS[number], Record<string, unknown>, string][] = [
    [chat, { messages: 'hi' }, 'messages'],
    [chat, { messages: [null] }, 'messages'],
    [chat, { messages: [{ role: 'user', content: 5 }] }, 'content'],
    [chat, { messages: [call] }, 'tool_calls.function'],
    [chat, { messages: [{ role: 'assistant', tool_calls: 'a' }] }, 'tool_calls'],
    [chat, { tools: [null] }, 'tools'],
    [responses, { input: 5 }, 'input'],
    [responses, { input: [{ role: 'user', content: [7] }] }, 'content'],
    [responses, { input: [{ type: 'function_call_output', call_id: 'c', output: 5 }] }, 'output'],
    [responses, { tools: [null] }, 'tools'],
    [messages, { messages: 'hi' }, 'messages'],
    [messages, { messages: [{ role: 'user', content: 5 }] }, 'content'],
    [messages, { tools: [null] }, 'tools'],
    [messages, { system: [7] }, 'system'],
    [gemini, { contents: [null] }, 'contents'],
    [gemini, { contents: [{ role: 'user', parts: 'hi' }] }, 'parts'],
    [gemini, { tools: [null] }, 'tools'],
    [gemini, { tools: [{ functionDeclarations: 'search' }] }, 'functionDeclarations'],
  ];
  for (const [endpoint, body, field] of cases) {
    const response = await walletFetch(endpoint.url, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.equal(response.status, 400, `${endpoint.name} with ${JSON.stringify(body)}`);
    const payload = await response.json() as { error: { type?: string; status?: string; message: string } };
    assert.equal(payload.error.type ?? payload.error.status, endpoint.errorType);
    const expected = field === 'tool_calls.function' ? 'an object' : 'a list of objects';
    assert.equal(payload.error.message, `The field ${field} of the request is not ${expected}`);
  }
  assert.equal(connected, 0);
});

test('the OpenAI SDK fails on attempt 1 with BadRequestError instead of retrying a malformed request', async () => {
  let attempts = 0;
  const walletFetch = createWalletFetch(async () => {
    throw new Error('should not connect');
  });
  const client = new OpenAI({
    apiKey: 'aiwallet',
    fetch: (input, init) => {
      attempts += 1;
      return walletFetch(input, init);
    },
  });
  await assert.rejects(
    client.chat.completions.create({ model: 'x', messages: 'hi' as unknown as OpenAI.ChatCompletionMessageParam[] }),
    OpenAI.BadRequestError,
  );
  assert.equal(attempts, 1);
});

// A web account whose every answer the token limit cuts in the middle of a tool call, counting the answers asked.
function cutToolCallAccount() {
  const asked = { generations: 0 };
  const cut = [
    { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', type: 'function',
      function: { name: 'search', arguments: '{"query":"a long' } }] } }] },
    { choices: [{ delta: {}, finish_reason: 'length' }] },
  ];
  const session = webSession({
    providerId: 'openrouter', providerName: 'OpenRouter', model: 'google/gemini-3.8-flash',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    credential: async () => ({ account: 'openrouter', key: 'sk-or-test' }),
    renew: async () => null,
    onRefused: () => undefined,
    fetch: async () => {
      asked.generations += 1;
      const events = [...cut.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`), 'data: [DONE]\n\n'];
      return new Response(events.join(''), { headers: { 'Content-Type': 'text/event-stream' } });
    },
  });
  const fetch = createWalletFetch(async () => ({ status: 'connected', providerName: 'OpenRouter', session }));
  return { asked, fetch };
}

// An answer that stopped in its middle was already written, and paid for, in part, so the SDK does not ask the
// account for it again on its own.
test('the OpenAI SDK asks a web account once for an answer whose tool call the token limit cut', async () => {
  const { asked, fetch } = cutToolCallAccount();
  const client = new OpenAI({ apiKey: 'aiwallet', fetch });
  const tools = [{ type: 'function' as const, function: { name: 'search', parameters: { type: 'object' } } }];
  await assert.rejects(
    client.chat.completions.create({
      model: 'x', messages: [{ role: 'user', content: 'Find it' }], tools, max_tokens: 64,
    }),
    OpenAI.APIError,
  );
  assert.equal(asked.generations, 1);
});

test('the Anthropic SDK asks a web account once for an answer whose tool call the token limit cut', async () => {
  const { asked, fetch } = cutToolCallAccount();
  const client = new Anthropic({ apiKey: 'aiwallet', fetch });
  const tools = [{ name: 'search', input_schema: { type: 'object' as const } }];
  await assert.rejects(
    client.messages.create({ model: 'x', max_tokens: 64, messages: [{ role: 'user', content: 'Find it' }], tools }),
    Anthropic.APIError,
  );
  assert.equal(asked.generations, 1);
});
