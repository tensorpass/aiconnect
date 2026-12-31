// An answer the browser itself cancels as the page goes, as Safari does before `pagehide` runs (chatRun.ts): the
// question stays in the conversation the next page takes back, with the words written so far and as stopped, where a
// failure left the turn out of it and the visitor's question with it. A failure the module can name is not one of
// those: its turn stays out wherever the page goes next, as on a page that stays. A chat removed from a page that
// stays, as when the page writes its own HTML again, keeps the answer it streams the same way, and an answer that
// failed before the chat was removed stays a failure.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WalletRequestError } from '@tensorpass/aiconnect';
import type { ChatRequest, ChatResponse, ProviderSession } from '@tensorpass/aiconnect';
import { conversationKey } from './savedConversation.ts';
import type { ChatTurn, UseAiChatOptions } from './useAiChat.ts';
import { cells, connect, runCleanups, useAiChat } from './chatHook.testing.ts';

const BOOKS = 'You answer about books.';
const QUESTION = 'Which calm books do you have?';
const WORDS = 'Here are three calm books.';
// The key `useAiChat` keeps the conversation of `BOOKS` under.
const SHOP = conversationKey({ variant: 'hook', system: BOOKS });

// A page's tab whose `pagehide` a test fires itself: Safari cancels the answer's request first and only then fires
// it, so the test does the same.
function openTab(t: { after: (cleanup: () => void) => void }): { stored: Map<string, string>; pagehide: () => void } {
  const stored = new Map<string, string>();
  const listeners = new Map<string, () => void>();
  const sessionStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  };
  Object.assign(globalThis, {
    window: {
      sessionStorage,
      addEventListener: (type: string, listener: () => void) => void listeners.set(type, listener),
      removeEventListener: (type: string) => void listeners.delete(type),
    },
  });
  // The chat leaves the page before the tab goes, so its cleanups find the window they listened on.
  t.after(() => {
    runCleanups();
    Reflect.deleteProperty(globalThis, 'window');
  });
  return { stored, pagehide: () => listeners.get('pagehide')?.() };
}

// A session whose answer streams its first words and then ends with the error a browser gives a request it cancelled
// as the page went: the run's own signal is not aborted, so no Stop of the visitor ended it.
const cancelledSession = (): ProviderSession => ({
  providerId: 'aiwallet',
  model: 'm',
  chat: async (request: ChatRequest): Promise<ChatResponse> => {
    request.onText?.(WORDS);
    throw new DOMException('The operation was aborted.', 'AbortError');
  },
});

// A session whose answer fails the way the wallet refuses one it can name: the account that answers has no credit
// left, which the module reads from the code of the failure (failures.ts of the core).
const refusedSession = (): ProviderSession => ({
  providerId: 'aiwallet',
  model: 'm',
  chat: async (request: ChatRequest): Promise<ChatResponse> => {
    request.onText?.(WORDS);
    throw Object.assign(new Error('The account has no credit left.'), { code: 'account_no_credit' });
  },
});

// A session whose answer streams its first words and then fails as a web account's does when the browser cancels its
// request: the cut stream reads as an interrupted answer, with the code the core gives it
// (openAiCompatibleSession.ts, brokenStream).
const interruptedSession = (): ProviderSession => ({
  providerId: 'aiwallet',
  model: 'm',
  chat: async (request: ChatRequest): Promise<ChatResponse> => {
    request.onText?.(WORDS);
    throw new WalletRequestError('Claude: the stream was cut', 520, undefined, 'answer_interrupted');
  },
});

// A session whose answer fails with the code of a provider that answered an error, which no page leaving explains.
const providerDownSession = (): ProviderSession => ({
  providerId: 'aiwallet',
  model: 'm',
  chat: async (request: ChatRequest): Promise<ChatResponse> => {
    request.onText?.(WORDS);
    throw new WalletRequestError('Claude answered 500', 500);
  },
});

// A session whose answer streams its first words and then stays open, as a slow answer does.
const slowSession = (): ProviderSession => ({
  providerId: 'aiwallet',
  model: 'm',
  chat: async (request: ChatRequest): Promise<ChatResponse> => {
    request.onText?.(WORDS);
    return new Promise<ChatResponse>(() => undefined);
  },
});

// Lets the settled state the effects wait for arrive.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// Starts a render of the hook from its first cell, as React does once its state changed.
function nextRender(): void {
  runCleanups();
  cells.cursor = 0;
  cells.effects = [];
}

// Renders the hook again and runs the effects of that render, as React does.
function useRenderedChat(options: UseAiChatOptions) {
  nextRender();
  const chat = useAiChat(options);
  for (const effect of cells.effects) {
    const cleanup = effect();
    if (typeof cleanup === 'function') {
      cells.cleanups.push(cleanup as () => void);
    }
  }
  return chat;
}

test('a question whose answer the browser cancelled as the page went is kept as stopped', async (t) => {
  const tab = openTab(t);
  connect(cancelledSession());
  const chat = useRenderedChat({ system: BOOKS });
  await settle();
  await chat.send(QUESTION);
  // The cancellation is a failure on the page that stays, and it is reported as one: the retry the module offers is the
  // visitor's way on. The browser's `pagehide` follows it as the page goes, and the page that shows the chat next reads
  // the question back as stopped, with the words written so far, instead of losing it with the failure.
  const failed = useRenderedChat({ system: BOOKS });
  assert.equal(typeof failed.error, 'string');
  tab.pagehide();
  const kept: { turns: ChatTurn[] } = JSON.parse(tab.stored.get(SHOP) ?? '{"turns":[]}');
  assert.deepEqual(kept.turns.map(({ question, stopped, answer }) => ({ question, stopped, answer: /Here are three/.test(
    answer) })), [{ question: QUESTION, stopped: true, answer: true }]);
});

test('an answer a web account cancelled as the page went is kept, with the code its cut stream gives', async (t) => {
  const tab = openTab(t);
  connect(interruptedSession());
  const chat = useRenderedChat({ system: BOOKS });
  await settle();
  await chat.send(QUESTION);
  // The cut stream is a failure the visitor reads on the page that stays, and the browser's `pagehide` follows it.
  const failed = useRenderedChat({ system: BOOKS });
  assert.equal(failed.refusal, 'answer_interrupted');
  tab.pagehide();
  const kept: { turns: ChatTurn[] } = JSON.parse(tab.stored.get(SHOP) ?? '{"turns":[]}');
  assert.deepEqual(kept.turns.map(({ question, stopped }) => ({ question, stopped })),
    [{ question: QUESTION, stopped: true }]);
});

test('an interrupted answer is kept as stopped when the page goes, however long after the failure', async (t) => {
  const tab = openTab(t);
  connect(interruptedSession());
  const chat = useRenderedChat({ system: BOOKS });
  await settle();
  await chat.send(QUESTION);
  // The visitor reads the failure and stays five seconds with no new question, while the page renders again: the rule
  // keys on the failure's code, so the `pagehide` that follows keeps the question as stopped all the same.
  t.mock.timers.enable({ apis: ['Date'] });
  t.mock.timers.tick(5_000);
  useRenderedChat({ system: BOOKS });
  const failed = useRenderedChat({ system: BOOKS });
  assert.equal(failed.refusal, 'answer_interrupted');
  tab.pagehide();
  const kept: { turns: ChatTurn[] } = JSON.parse(tab.stored.get(SHOP) ?? '{"turns":[]}');
  assert.deepEqual(kept.turns.map(({ question, stopped }) => ({ question, stopped })),
    [{ question: QUESTION, stopped: true }]);
});

test('a failure no page leaving explains stays a failure, and its turn is not kept', async (t) => {
  const tab = openTab(t);
  connect(providerDownSession());
  const chat = useRenderedChat({ system: BOOKS });
  await settle();
  await chat.send(QUESTION);
  const failed = useRenderedChat({ system: BOOKS });
  // A provider that answered an error is a failure of its own, which the visitor read on the page that stayed.
  assert.equal(failed.refusal, 'provider_down');
  tab.pagehide();
  assert.equal(tab.stored.get(SHOP), undefined);
});

test('without a page leaving, a cancelled answer keeps nothing, as before', async (t) => {
  const tab = openTab(t);
  connect(cancelledSession());
  const chat = useRenderedChat({ system: BOOKS });
  await settle();
  await chat.send(QUESTION);
  const failed = useRenderedChat({ system: BOOKS });
  assert.equal(typeof failed.error, 'string');
  const last = failed.turns.at(-1);
  assert.deepEqual({ stopped: Boolean(last?.stopped), failed: Boolean(last?.failed) },
    { stopped: false, failed: true });
  // No `pagehide` here, and this test fires none: a page that stays keeps no failed turn, as it kept none before.
  assert.equal(tab.stored.get(SHOP), undefined);
});

test('a failure the module names stays a failure as the page goes, and its turn is not kept', async (t) => {
  const tab = openTab(t);
  connect(refusedSession());
  const chat = useRenderedChat({ system: BOOKS });
  await settle();
  await chat.send(QUESTION);
  const failed = useRenderedChat({ system: BOOKS });
  // No credit left is a failure of its own, which the visitor read on the page that stayed.
  assert.equal(failed.refusal, 'account_no_credit');
  const last = failed.turns.at(-1);
  assert.deepEqual({ stopped: Boolean(last?.stopped), failed: Boolean(last?.failed) },
    { stopped: false, failed: true });
  // The page goes after it, and the failure stays one: the question is not kept as a stop, as it was not before the
  // page-leave case existed.
  tab.pagehide();
  assert.equal(tab.stored.get(SHOP), undefined);
});

test('a chat removed from the page as its answer streams keeps the question and the words so far as stopped',
  async (t) => {
    const tab = openTab(t);
    connect(slowSession());
    const chat = useRenderedChat({ system: BOOKS });
    await settle();
    void chat.send(QUESTION);
    await settle();
    // A page that writes its own HTML again removes the chat with no `pagehide`, so only what the removal keeps counts.
    useRenderedChat({ system: BOOKS });
    tab.stored.clear();
    runCleanups();
    const kept: { turns: ChatTurn[] } = JSON.parse(tab.stored.get(SHOP) ?? '{"turns":[]}');
    assert.deepEqual(kept.turns.map(({ question, stopped, answer }) => ({ question, stopped, answer })),
      [{ question: QUESTION, stopped: true, answer: WORDS }]);
  });

test('an answer that failed before the chat is removed stays a failure, and its turn is not kept', async (t) => {
  const tab = openTab(t);
  connect(interruptedSession());
  const chat = useRenderedChat({ system: BOOKS });
  await settle();
  await chat.send(QUESTION);
  const failed = useRenderedChat({ system: BOOKS });
  assert.equal(failed.refusal, 'answer_interrupted');
  // The page then writes its own HTML again, with no `pagehide`. No answer runs as the chat leaves, so the failure
  // the visitor read stays one, where a page that goes would keep its question as stopped.
  runCleanups();
  assert.equal(tab.stored.get(SHOP), undefined);
});
