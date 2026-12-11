import assert from 'node:assert/strict';
import { test } from 'node:test';
import OpenAI from 'openai';
import type { ConnectedState } from '../connectionState.ts';
import type { ChatRequest, ProviderSession } from '../types.ts';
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

test('malformed request fields answer 400 across all four protocols instead of leaking a 500 TypeError', async () => {
  let connected = 0;
  const walletFetch = createWalletFetch(async () => {
    connected += 1;
    throw new Error('should not connect');
  });
  const cases: { url: string; errorType: string; body: Record<string, unknown> }[] = [
    { url: CHAT_URL, errorType: 'invalid_request_error', body: { messages: 'hi' } },
    { url: CHAT_URL, errorType: 'invalid_request_error', body: { messages: [null] } },
    { url: CHAT_URL, errorType: 'invalid_request_error', body: { messages: [{ role: 'user', content: 5 }] } },
    { url: CHAT_URL, errorType: 'invalid_request_error', body: { tools: [null] } },
    { url: PROTOCOL_ENDPOINTS[1].url, errorType: 'invalid_request_error', body: { input: 5 } },
    { url: PROTOCOL_ENDPOINTS[1].url, errorType: 'invalid_request_error', body: { tools: [null] } },
    { url: PROTOCOL_ENDPOINTS[2].url, errorType: 'invalid_request_error', body: { messages: 'hi' } },
    {
      url: PROTOCOL_ENDPOINTS[2].url,
      errorType: 'invalid_request_error',
      body: { messages: [{ role: 'user', content: 5 }] },
    },
    { url: PROTOCOL_ENDPOINTS[2].url, errorType: 'invalid_request_error', body: { tools: [null] } },
    { url: PROTOCOL_ENDPOINTS[3].url, errorType: 'INVALID_ARGUMENT', body: { contents: [null] } },
    { url: PROTOCOL_ENDPOINTS[3].url, errorType: 'INVALID_ARGUMENT', body: { tools: [null] } },
  ];
  for (const item of cases) {
    const response = await walletFetch(item.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(item.body),
    });
    assert.equal(response.status, 400, `${item.url} with ${JSON.stringify(item.body)}`);
    const payload = await response.json() as { error: { type?: string; status?: string; message: string } };
    assert.equal(payload.error.type ?? payload.error.status, item.errorType);
    assert.doesNotMatch(payload.error.message, /is not a function|Cannot read properties/);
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
