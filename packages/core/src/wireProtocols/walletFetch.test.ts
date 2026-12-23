// AiConnect.fetch at its edge: a request the SDK stops before the visitor approves the site, and a body or a field
// of the wrong shape or of a type other than text, each answered in the protocol's own error before any connection.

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

// Each reader quotes these fields in the refusal of a value it does not take, and a value that cannot become a text
// threw a TypeError while the refusal was built, a 500 the SDKs try again (#900).
test('a type, a role or a mode that is not a text answers 400 naming the field, in each protocol, without connecting',
  async () => {
    let connected = 0;
    const walletFetch = createWalletFetch(async () => {
      connected += 1;
      throw new Error('should not connect');
    });
    const [chat, , messages, gemini] = PROTOCOL_ENDPOINTS;
    const hi = [{ role: 'user', parts: [{ text: 'Hi' }] }];
    const search = [{ functionDeclarations: [{ name: 'search' }] }];
    const cases: [typeof PROTOCOL_ENDPOINTS[number], string, (value: unknown) => Record<string, unknown>][] = [
      [chat, 'tools.type', (type) => ({ messages: [{ role: 'user', content: 'Hi' }], tools: [{ type }] })],
      [chat, 'messages.role', (role) => ({ messages: [{ role, content: 'Hi' }] })],
      [messages, 'content.type', (type) => ({ messages: [{ role: 'user', content: [{ type, text: 'Hi' }] }] })],
      [messages, 'system.type', (type) => ({ system: [{ type }], messages: [{ role: 'user', content: 'Hi' }] })],
      [gemini, 'generationConfig.responseMimeType', (responseMimeType) => ({
        contents: hi, generationConfig: { responseMimeType },
      })],
      [gemini, 'toolConfig.functionCallingConfig.mode', (mode) => ({
        contents: hi, tools: search, toolConfig: { functionCallingConfig: { mode } },
      })],
    ];
    for (const [endpoint, field, body] of cases) {
      for (const value of [{ toString: null }, 7, ['text']]) {
        const response = await walletFetch(endpoint.url, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body(value)),
        });
        assert.equal(response.status, 400, `${field} holding ${JSON.stringify(value)}`);
        const payload = await response.json() as { error: { message: string } };
        assert.equal(payload.error.message, `The field ${field} of the request is not a text`);
      }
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

// No import to add: these blocks use only `assert`, `test`, `ConnectedState`, `ProviderSession`, `createWalletFetch`,
// `CHAT_URL`, `approvingWallet` and `settle`, already in walletFetch.test.ts, and Node's global `process`.

// A wallet that ignores the signal, as a local session can (#1058): its answer waits for `release` and it never
// calls `onStart`. `reached` settles once the chat reaches the session.
function ignoringWallet() {
  let release: () => void = () => undefined;
  let reach: () => void = () => undefined;
  const reached = new Promise<void>((resolve) => {
    reach = resolve;
  });
  const session: ProviderSession = {
    providerId: 'local',
    model: '',
    chat: () => {
      reach();
      return new Promise((resolve) => {
        release = () => resolve({ message: { role: 'assistant', content: 'Late' }, finishReason: 'stop', model: 'm' });
      });
    },
  };
  const state: ConnectedState = { status: 'connected', providerName: 'Local', session };
  return { reached, release: () => release(), fetch: createWalletFetch(async () => state) };
}

// The work's outcome, or a failure once a short wait passes, so a fetch that never settles fails its test instead
// of holding the suite.
function within<T>(work: Promise<T>, ms = 200): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`still waiting after ${ms} ms`)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

const isReason = (reason: Error) => (error: unknown) => {
  assert.equal(error, reason);
  return true;
};

for (const stream of [false, true]) {
  const streamed = stream ? ', streamed' : '';
  test(
    `a request stopped after the wallet is asked rejects at once with its reason, ignored by the wallet${streamed}`,
    { timeout: 5_000 },
    async (t) => {
      const unhandled: unknown[] = [];
      const onUnhandled = (reason: unknown) => void unhandled.push(reason);
      process.on('unhandledRejection', onUnhandled);
      t.after(() => process.off('unhandledRejection', onUnhandled));
      const wallet = ignoringWallet();
      t.after(wallet.release);
      const controller = new AbortController();
      const reason = new Error('The app stopped the answer');
      const asked = wallet.fetch(CHAT_URL, {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({ model: 'x', stream, messages: [{ role: 'user', content: 'Hi' }] }),
      });
      await within(wallet.reached);
      controller.abort(reason);
      // The wallet has not answered: the request settles on the abort alone.
      await assert.rejects(within(asked), isReason(reason));
      // Its late answer is dropped.
      wallet.release();
      await settle();
      assert.deepEqual(unhandled, []);
    },
  );
}

// The order of #1058: the late answer arrives after the stop and before the app reads the fetch. A whole answer
// resolved with it as a 200.
test('a request stopped after the wallet is asked does not resolve with the late answer', { timeout: 5_000 },
  async () => {
    const wallet = ignoringWallet();
    const controller = new AbortController();
    const reason = new Error('The app stopped the answer');
    const asked = wallet.fetch(CHAT_URL, {
      method: 'POST',
      signal: controller.signal,
      body: JSON.stringify({ model: 'x', messages: [{ role: 'user', content: 'Hi' }] }),
    });
    await within(wallet.reached);
    controller.abort(reason);
    wallet.release();
    await assert.rejects(within(asked), isReason(reason));
  });

for (const stream of [false, true]) {
  test(`a wallet that answers a request whose signal never aborts answers 200${stream ? ', streamed' : ''}`,
    async () => {
      const wallet = approvingWallet();
      wallet.approve();
      const controller = new AbortController();
      const response = await within(wallet.fetch(CHAT_URL, {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({ model: 'x', stream, messages: [{ role: 'user', content: 'Hi' }] }),
      }));
      assert.equal(response.status, 200);
      assert.match(await within(response.text()), /Hello/);
      assert.equal(wallet.chats.length, 1);
    });
}
