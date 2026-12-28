// Wallet-side stop persistence in `useKeptConversation` (useKeptConversation.ts): repeated reloads in the active
// language, synchronous `pagehide` after clearing `latestFailure`, newer-question precedence and visitor isolation.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AiConnect, ChatGuard, ChatMessage, ConnectionState } from '@tensorpass/aiconnect';
import type { AnswerFailure, RunningAnswer } from './chatRun.ts';
import { builtInFailureMessages, cells, runCleanups } from './chatHook.testing.ts';
import type { FailureMessages } from './messages.ts';
import { conversationKey } from './savedConversation.ts';
import type { ChatTurn } from './useAiChat.ts';
import type { KeptChat } from './useKeptConversation.ts';

const { useKeptConversation } = await import('./useKeptConversation.ts');

const BOOKS = 'You answer about books.';
const SHOP = conversationKey({ variant: 'hook', system: BOOKS });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const CONNECTED: ConnectionState = {
  status: 'connected',
  providerName: 'Claude',
  model: 'm',
  session: {} as Extract<ConnectionState, { status: 'connected' }>['session'],
  reads: { image: false, pdf: false },
};

function openTab(t: { after: (cleanup: () => void) => void }) {
  const values = new Map<string, string>();
  const pagehide = new Set<() => void>();
  Object.assign(globalThis, {
    window: {
      sessionStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => void values.set(key, value),
        removeItem: (key: string) => void values.delete(key),
      },
      addEventListener: (event: string, listener: () => void) => {
        if (event === 'pagehide') {
          pagehide.add(listener);
        }
      },
      removeEventListener: (event: string, listener: () => void) => {
        if (event === 'pagehide') {
          pagehide.delete(listener);
        }
      },
    },
  });
  t.after(() => {
    runCleanups();
    Reflect.deleteProperty(globalThis, 'window');
  });
  return { values, firePagehide: () => pagehide.forEach((listener) => listener()) };
}

function clientFor(walletHost: AiConnect['walletHost'] = 'extension'): AiConnect {
  return {
    state: CONNECTED,
    walletHost,
    settledState: async () => CONNECTED,
    subscribe: () => () => undefined,
  } as unknown as AiConnect;
}

function nextRender(): void {
  runCleanups();
  cells.cursor = 0;
  cells.effects = [];
}

function useRenderedKept(kept: KeptChat) {
  nextRender();
  const result = useKeptConversation(kept);
  for (const effect of cells.effects) {
    const cleanup = effect();
    if (typeof cleanup === 'function') {
      cells.cleanups.push(cleanup as () => void);
    }
  }
  return result;
}

function mountKept(options: {
  walletHost?: AiConnect['walletHost'];
  turns?: ChatTurn[];
  transcript?: ChatMessage[];
  turnStarts?: number[];
  failure?: AnswerFailure | null;
  failureMessages?: FailureMessages;
  visitor?: string | null;
} = {}) {
  runCleanups();
  cells.values = [];
  cells.cursor = 0;
  cells.effects = [];
  const latestTurns = { current: options.turns ?? [] };
  const latestFailure = { current: options.failure ?? null };
  const transcript = { current: options.transcript ?? [{ role: 'system', content: BOOKS }] };
  const turnStarts = { current: options.turnStarts ?? [] };
  const kept: KeptChat = {
    key: SHOP,
    client: clientFor(options.walletHost),
    system: BOOKS,
    visitor: options.visitor,
    transcript,
    turnStarts,
    resumes: false,
    activeGuard: { current: null as ChatGuard | null },
    setGuard: () => undefined,
    setTurns: (change) => {
      latestTurns.current = typeof change === 'function' ? change(latestTurns.current) : change;
    },
    failureMessages: options.failureMessages ?? builtInFailureMessages.en,
    setFailure: (change) => {
      latestFailure.current = typeof change === 'function' ? change(latestFailure.current) : change;
    },
    running: {
      get turns() {
        return latestTurns.current;
      },
      busy: false,
      failure: latestFailure.current,
      latestTurns,
      latestFailure,
      answer: { current: null as RunningAnswer | null },
    },
  };
  return { kept, latestTurns, latestFailure, transcript, turnStarts };
}

test('a wallet stop survives repeated reloads in the active language without keeping its error', async (t) => {
  const tab = openTab(t);
  const first = mountKept({
    turns: [{ question: 'Order Piranesi', answer: 'Half', tools: [], failed: true }],
    turnStarts: [1],
    failure: {
      text: 'The answer was stopped in AI Wallet. Ask again when you are ready.',
      code: 'answer_stopped',
      cause: new Error('SECRET_RAW_ERROR_DETAIL'),
    },
  });
  useRenderedKept(first.kept);
  await settle();
  useRenderedKept(first.kept);
  const stored = tab.values.get(SHOP)!;
  assert.doesNotMatch(stored, /SECRET_RAW_ERROR_DETAIL|Ask again when you are ready/);
  assert.equal((JSON.parse(stored) as { failure?: string }).failure, 'answer_stopped');

  const second = mountKept({ walletHost: 'app', failureMessages: builtInFailureMessages.fr });
  useRenderedKept(second.kept);
  await settle();
  assert.equal(second.latestFailure.current?.code, 'answer_stopped');
  assert.equal(second.latestFailure.current?.cause, null);
  assert.match(second.latestFailure.current!.text, /TensorPass.*arrêtée|arrêtée.*TensorPass/);
  tab.firePagehide();

  const third = mountKept();
  useRenderedKept(third.kept);
  await settle();
  assert.equal(third.latestTurns.current[0].question, 'Order Piranesi');
  assert.equal(third.latestFailure.current?.code, 'answer_stopped');
  assert.equal(third.latestFailure.current?.text, 'The answer was stopped in AI Wallet. Ask again when you are ready.');
  assert.equal(third.latestFailure.current?.cause, null);
});

test('clearing a wallet stop before pagehide leaves the earlier completed turn without a notice', async (t) => {
  const tab = openTab(t);
  const first = mountKept({
    turns: [
      { question: 'First?', answer: 'First answer done', tools: [] },
      { question: 'Second?', answer: '', tools: [], failed: true },
    ],
    transcript: [
      { role: 'system', content: BOOKS },
      { role: 'user', content: 'First?' },
      { role: 'assistant', content: 'First answer done' },
    ],
    turnStarts: [1, 3],
    failure: { text: 'Stopped', code: 'answer_stopped', cause: null },
  });
  useRenderedKept(first.kept);
  await settle();
  useRenderedKept(first.kept);
  assert.equal((JSON.parse(tab.values.get(SHOP)!) as { failure?: string }).failure, 'answer_stopped');

  // Drop Q2 and clear latestFailure.current to null before React re-renders (running.failure stays stale).
  first.latestTurns.current = first.latestTurns.current.slice(0, -1);
  first.turnStarts.current = first.turnStarts.current.slice(0, -1);
  first.latestFailure.current = null;
  tab.firePagehide();

  const saved = JSON.parse(tab.values.get(SHOP)!) as { turns: ChatTurn[]; failure?: string };
  assert.deepEqual(saved.turns.map(({ question, answer }) => [question, answer]), [['First?', 'First answer done']]);
  assert.equal(saved.failure, undefined);

  const remounted = mountKept();
  useRenderedKept(remounted.kept);
  await settle();
  assert.deepEqual(remounted.latestTurns.current, [{ question: 'First?', answer: 'First answer done', tools: [] }]);
  assert.equal(remounted.latestFailure.current, null);
  assert.deepEqual(remounted.turnStarts.current, [1]);
  assert.equal(remounted.transcript.current.length, 3);
});

test('a restored stop never overrides a newer question and drops its stale failed turn', async (t) => {
  const tab = openTab(t);
  tab.values.set(SHOP, JSON.stringify({
    format: 2, open: true, account: null, failure: 'answer_stopped',
    turns: [
      { question: 'First?', answer: 'One.', tools: [] },
      { question: 'Stopped?', answer: 'Half', tools: [], failed: true },
    ],
    exchanges: [[{ role: 'user', content: 'First?' }, { role: 'assistant', content: 'One.' }], []],
  }));
  const page = mountKept({
    turns: [{ question: 'New question?', answer: 'Fresh.', tools: [] }],
    transcript: [
      { role: 'system', content: BOOKS },
      { role: 'user', content: 'New question?' },
      { role: 'assistant', content: 'Fresh.' },
    ],
    turnStarts: [1],
  });
  useRenderedKept(page.kept);
  await settle();
  assert.equal(page.latestFailure.current, null);
  assert.deepEqual(page.latestTurns.current.map(({ question }) => question), ['First?', 'New question?']);
});

test('another visitor takes back no kept wallet stop', async (t) => {
  const tab = openTab(t);
  tab.values.set(SHOP, JSON.stringify({
    format: 2, open: true, account: null, visitor: 'alice', failure: 'answer_stopped',
    turns: [{ question: 'Alice question', answer: '', tools: [], failed: true }],
    exchanges: [[]],
  }));
  const page = mountKept({ visitor: 'bob' });
  useRenderedKept(page.kept);
  await settle();
  assert.deepEqual(page.latestTurns.current, []);
  assert.equal(page.latestFailure.current, null);
  assert.equal(tab.values.has(SHOP), false);
});
