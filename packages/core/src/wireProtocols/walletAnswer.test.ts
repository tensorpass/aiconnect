// askWallet at its own edge: the start it promises, the text it streams and the result it passes on, for a wallet
// that names the account that answers, one that never does, and one that fails before naming it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatRequest, ChatResponse, ChatStart, ProviderSession } from '../types.ts';
import { WalletRequestError } from '../walletProvider.ts';
import { askWallet } from './walletAnswer.ts';

const START: ChatStart = { providerName: 'Claude', model: 'claude-haiku-5-5' };

const RESULT: ChatResponse = {
  message: { role: 'assistant', content: 'Dune costs 12 EUR.' },
  finishReason: 'stop',
  model: 'claude-haiku-5-5',
};

// A session whose chat runs `answer`, the way a wallet answers: it calls the request's `onStart` and `onText`
// before it resolves.
function sessionThat(answer: (request: ChatRequest) => Promise<ChatResponse>) {
  const requests: ChatRequest[] = [];
  const session: ProviderSession = {
    providerId: 'aiwallet',
    model: '',
    chat(request) {
      requests.push(request);
      return answer(request);
    },
  };
  return { requests, session };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function collect(texts: AsyncGenerator<string>): Promise<string[]> {
  const all: string[] = [];
  for await (const text of texts) {
    all.push(text);
  }
  return all;
}

test('the start names who answers before the text, and the result follows the text', async () => {
  const wallet = sessionThat(async (request) => {
    request.onStart?.(START);
    request.onText?.('Dune costs ');
    request.onText?.('12 EUR.');
    return RESULT;
  });
  const answer = askWallet(wallet.session, { messages: [{ role: 'user', content: 'How much is Dune?' }] });

  assert.deepEqual(await answer.started, START);
  assert.deepEqual(await collect(answer.texts()), ['Dune costs ', '12 EUR.']);
  assert.deepEqual(await answer.result, RESULT);
});

test('the request reaches the wallet as the site wrote it, with a start and a text handler', async () => {
  const wallet = sessionThat(async (request) => {
    request.onStart?.(START);
    return RESULT;
  });
  const signal = new AbortController().signal;
  const messages: ChatRequest['messages'] = [{ role: 'user', content: 'How much is Dune?' }];
  const answer = askWallet(wallet.session, { messages, signal, options: { temperature: 0.2 } });

  await answer.result;
  assert.equal(wallet.requests.length, 1);
  assert.equal(wallet.requests[0].messages, messages);
  assert.equal(wallet.requests[0].signal, signal);
  assert.deepEqual(wallet.requests[0].options, { temperature: 0.2 });
  // The site reads the text through `texts()`, not through the handler it did not pass.
  assert.equal(typeof wallet.requests[0].onText, 'function');
});

test('an answer that fails before the wallet names anyone fails its start with the same failure', async () => {
  const failure = new Error('the wallet is locked');
  const wallet = sessionThat(async () => {
    throw failure;
  });
  const answer = askWallet(wallet.session, { messages: [{ role: 'user', content: 'How much is Dune?' }] });

  // The failure reaches the start, so it can still become an HTTP error.
  await assert.rejects(answer.started, failure);
  await assert.rejects(answer.result, failure);
  assert.deepEqual(await collect(answer.texts()), []);
});

test('an answer the wallet never names fails its start once it is whole, and its result still answers', async () => {
  const wallet = sessionThat(async () => RESULT);
  const answer = askWallet(wallet.session, { messages: [{ role: 'user', content: 'How much is Dune?' }] });

  await assert.rejects(answer.started, (error: unknown) => {
    assert.ok(error instanceof WalletRequestError);
    assert.equal(error.status, 502);
    assert.match(error.message, /without naming the account that answers/);
    return true;
  });
  assert.deepEqual(await answer.result, RESULT);
});

test('the text ends when the answer does, even when the wallet streams none', async () => {
  const wallet = sessionThat(async () => RESULT);
  const answer = askWallet(wallet.session, { messages: [{ role: 'user', content: 'How much is Dune?' }] });

  assert.deepEqual(await collect(answer.texts()), []);
});

test('the text waits for a piece the wallet sends after the reader asked for one', async () => {
  let send: (delta: string) => void = () => undefined;
  const wallet = sessionThat(async (request) => {
    await new Promise<void>((resolve) => {
      send = (delta) => {
        request.onText?.(delta);
        resolve();
      };
    });
    return RESULT;
  });
  const answer = askWallet(wallet.session, { messages: [{ role: 'user', content: 'How much is Dune?' }] });

  const first = answer.texts().next();
  await settle();
  send('Dune costs 12 EUR.');
  assert.deepEqual(await first, { value: 'Dune costs 12 EUR.', done: false });
  assert.deepEqual(await collect(answer.texts()), []);
});

test('a whole answer no one reads a start from leaves no unhandled rejection', async () => {
  const wallet = sessionThat(async () => RESULT);
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const answer = askWallet(wallet.session, { messages: [{ role: 'user', content: 'How much is Dune?' }] });
    // A whole answer reads its result only, never its start.
    assert.deepEqual(await answer.result, RESULT);
    await settle();
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
