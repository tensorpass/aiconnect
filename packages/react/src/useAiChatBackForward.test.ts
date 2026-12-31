// These tests run `useAiChat` and the modules' `useModuleChat` on the stand-ins of React (chatHook.testing.ts) through
// the browser's Back and Forward. The visitor asks on a page, goes to the next page of the site and asks more there,
// then presses Back, and the browser gives the first page back from its back/forward cache as it was, with the older
// conversation in memory. On main at e87f595, 31 December 2026, that page wrote the older conversation over the newer
// one as the visitor left it or asked there, and the questions of the next page were lost. The tests fire the page's
// `pagehide` and `pageshow` as the browser does, and they play the other page of the tab by the record its chat keeps
// in the tab's sessionStorage.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  AiConnect, ChatMessage, ChatRequest, ChatResponse, ConnectionState, ProviderSession, ToolSource,
} from '@tensorpass/aiconnect';
import { conversationKey } from './savedConversation.ts';
import type { ChatTurn, UseAiChatOptions } from './useAiChat.ts';
import { answer, cells, connect, runCleanups, useAiChat, useModuleChat } from './chatHook.testing.ts';

const BOOKS = 'You answer about books.';
const options: UseAiChatOptions = { system: BOOKS };
// SHOP and INLINE are the keys `useAiChat` and the inline module keep the conversation of `BOOKS` under.
const SHOP = conversationKey({ variant: 'hook', system: BOOKS });
const INLINE = conversationKey({ variant: 'inline', system: BOOKS });
// BOOK_TOOLS is the site's tool, which finds books.
const BOOK_TOOLS: ToolSource = {
  listTools: async () => [{ name: 'search_books', description: 'Find books', inputSchema: { type: 'object' } }],
  callTool: async () => '["Piranesi"]',
};

interface Tab {
  stored: Map<string, string>;
  // The visitor leaves the page, and the browser keeps it in its back/forward cache.
  leave: () => void;
  // Back or Forward gives the page back from the cache.
  giveBack: () => void;
}

// openTab gives the tab's sessionStorage, which every page of the tab shares, and the window of the page under test.
function openTab(t: { after: (cleanup: () => void) => void }): Tab {
  const stored = new Map<string, string>();
  const listeners = new Map<string, Set<(event: { persisted: boolean }) => void>>();
  const sessionStorage = {
    get length() {
      return stored.size;
    },
    key: (index: number) => [...stored.keys()][index] ?? null,
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  };
  const fire = (type: string) => [...listeners.get(type) ?? []].forEach((listener) => listener({ persisted: true }));
  Object.assign(globalThis, {
    window: {
      sessionStorage,
      addEventListener: (type: string, listener: (event: { persisted: boolean }) => void) => {
        listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
      },
      removeEventListener: (type: string, listener: (event: { persisted: boolean }) => void) => {
        listeners.get(type)?.delete(listener);
      },
    },
  });
  t.after(() => {
    runCleanups();
    Reflect.deleteProperty(globalThis, 'window');
  });
  return { stored, leave: () => fire('pagehide'), giveBack: () => fire('pageshow') };
}

// nextRender starts a render of the hook from its first cell, as React does once its state changed.
function nextRender(): void {
  runCleanups();
  cells.cursor = 0;
  cells.effects = [];
}

function runEffects(): void {
  for (const effect of cells.effects) {
    const cleanup = effect();
    if (typeof cleanup === 'function') {
      cells.cleanups.push(cleanup as () => void);
    }
  }
}

// useRenderedChat renders the hook again and runs the effects of that render, as React does.
function useRenderedChat() {
  nextRender();
  const chat = useAiChat(options);
  runEffects();
  return chat;
}

// useRenderedModule renders the inline module's hook and runs the effects of that render.
function useRenderedModule(tools?: ToolSource) {
  nextRender();
  const chat = useModuleChat({ system: BOOKS, tools, variant: 'inline' });
  runEffects();
  return chat;
}

// settle lets the settled state the effects wait for arrive, and a stopped answer end.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const counted = (request: ChatRequest) => request.messages.filter(({ role }) => role === 'user').length;

// countingSession plays an AI that answers with the count of the questions it read, as the demo's played wallet does,
// so each answer shows which conversation the model got. With `unfinished`, its first answer streams its first words
// and then runs until the chat stops it.
function countingSession({ unfinished = false } = {}) {
  const requests: ChatRequest[] = [];
  const session: ProviderSession = {
    providerId: 'aiwallet',
    model: 'm',
    chat: (request) => {
      requests.push(request);
      if (unfinished && requests.length === 1) {
        request.onText?.('Here are three calm books.');
        return new Promise<ChatResponse>((_answered, failed) => request.signal?.addEventListener(
          'abort', () => failed(request.signal?.reason), { once: true }));
      }
      return Promise.resolve(answer(request, `You asked ${counted(request)} questions.`));
    },
  };
  return { session, requests };
}

interface Kept {
  turns: ChatTurn[];
  exchanges: ChatMessage[][];
  account: string | null;
  signInId?: string;
  free?: boolean;
}

const keptIn = (stored: Map<string, string>, key = SHOP): Kept => (
  JSON.parse(stored.get(key) ?? '{"turns":[],"exchanges":[]}') as Kept);
const questions = (turns: ChatTurn[]) => turns.map(({ question }) => question);

// askedElsewhere writes what another page of the tab keeps once it took the conversation back and the visitor asked
// `question` there, as that page's chat writes it, with `fields` for the account that answered it.
function askedElsewhere(stored: Map<string, string>, question: string, { key = SHOP, fields = {} } = {}): void {
  const kept = keptIn(stored, key);
  const text = `You asked ${kept.exchanges.flat().filter(({ role }) => role === 'user').length + 1} questions.`;
  kept.turns.push({ question, answer: text, tools: [] });
  kept.exchanges.push([{ role: 'user', content: question }, { role: 'assistant', content: text }]);
  stored.set(key, JSON.stringify({ ...kept, ...fields }));
}

test('a question asked on the next page stays kept once Back gives the page back, and the page goes on with it',
  async (t) => {
    const tab = openTab(t);
    const { session, requests } = countingSession();
    connect(session);
    const first = useRenderedChat();
    await settle();
    await first.send('A calm book for tonight');
    useRenderedChat();
    await settle();
    tab.leave();
    askedElsewhere(tab.stored, 'And one more?');

    tab.giveBack();
    const back = useRenderedChat();
    await settle();
    assert.deepEqual(questions(back.turns), ['A calm book for tonight', 'And one more?']);
    // The visitor leaves the page again, and the questions of the next page stay kept.
    tab.leave();
    assert.deepEqual(questions(keptIn(tab.stored).turns), ['A calm book for tonight', 'And one more?']);

    tab.giveBack();
    await useRenderedChat().send('A third one?');
    useRenderedChat();
    await settle();
    assert.equal(counted(requests.at(-1)!), 3, 'the model reads the questions of both pages');
    assert.deepEqual(questions(keptIn(tab.stored).turns),
      ['A calm book for tonight', 'And one more?', 'A third one?']);
  });

test('New chat on the next page leaves the page Back gives back empty', async (t) => {
  const tab = openTab(t);
  const { session, requests } = countingSession();
  connect(session);
  const first = useRenderedChat();
  await settle();
  await first.send('A calm book for tonight');
  useRenderedChat();
  await settle();
  tab.leave();
  // New chat on the next page forgets the conversation the tab kept.
  tab.stored.delete(SHOP);

  tab.giveBack();
  const back = useRenderedChat();
  await settle();
  assert.deepEqual(back.turns, []);
  tab.leave();
  assert.equal(tab.stored.get(SHOP), undefined);

  tab.giveBack();
  await useRenderedChat().send('A funny book');
  assert.equal(counted(requests.at(-1)!), 1, 'the model reads the new conversation alone');
});

test('an answer still running as the visitor left stops once Back gives the page back, and writes nothing more',
  async (t) => {
    const tab = openTab(t);
    const { session } = countingSession({ unfinished: true });
    connect(session);
    const first = useRenderedChat();
    await settle();
    void first.send('A calm book for tonight');
    await settle();
    // The page goes while the answer runs: it keeps the question as stopped, which the next page takes back. The test
    // renders the chat again only once the page is back, since the stand-ins run every cleanup at each render, and the
    // chat's cleanup stops its answer as the chat leaves the page.
    tab.leave();
    assert.deepEqual(keptIn(tab.stored).turns.map(({ stopped }) => stopped), [true]);
    askedElsewhere(tab.stored, 'And one more?');

    tab.giveBack();
    await settle();
    const back = useRenderedChat();
    assert.equal(back.busy, false, 'the answer the page ran stopped');
    assert.deepEqual(back.turns.map(({ question, answer: text, stopped }) => ({ question, text, stopped })), [
      { question: 'A calm book for tonight', text: 'Here are three calm books.', stopped: true },
      { question: 'And one more?', text: 'You asked 1 questions.', stopped: undefined },
    ]);
    tab.leave();
    assert.deepEqual(questions(keptIn(tab.stored).turns), ['A calm book for tonight', 'And one more?']);
  });

test('a page Forward gives back takes back the question asked on the page before it', async (t) => {
  const tab = openTab(t);
  tab.stored.set(SHOP, JSON.stringify({ format: 2, account: null, open: false,
    turns: [{ question: 'A calm book for tonight', answer: 'You asked 1 questions.', tools: [] }],
    exchanges: [[{ role: 'user', content: 'A calm book for tonight' },
      { role: 'assistant', content: 'You asked 1 questions.' }]] }));
  const { session, requests } = countingSession();
  connect(session);
  useRenderedChat();
  await settle();
  const next = useRenderedChat();
  await next.send('And one more?');
  useRenderedChat();
  await settle();
  // The visitor goes Back to the page before and asks again there, then goes Forward to this page.
  tab.leave();
  askedElsewhere(tab.stored, 'A third one?');

  tab.giveBack();
  const forward = useRenderedChat();
  await settle();
  assert.deepEqual(questions(forward.turns), ['A calm book for tonight', 'And one more?', 'A third one?']);
  await forward.send('And a fourth?');
  useRenderedChat();
  await settle();
  assert.equal(counted(requests.at(-1)!), 4);
  assert.deepEqual(questions(keptIn(tab.stored).turns).length, 4);
});

const ENDED: ConnectionState = { status: 'noWallet', free: { left: 0, ended: 'free_used' } };

// openPage opens a page whose client is in `state`, and `tell` moves the client to another state, as the client tells
// its listeners.
function openPage(state: ConnectionState, session: ProviderSession) {
  connect(session);
  const { client } = cells.context as { client: AiConnect & { state: ConnectionState } };
  const listeners = new Set<(next: ConnectionState) => void>();
  client.state = state;
  Object.assign(client, {
    settledState: async () => client.state,
    subscribe: (listener: (next: ConnectionState) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  });
  return (next: ConnectionState) => [...listeners].forEach((listener) => listener(client.state = next));
}

test('a page Back gives back while a question waited for a sign in takes back what the account answered since',
  async (t) => {
    const tab = openTab(t);
    const { session } = countingSession();
    const tell = openPage({ status: 'noWallet', free: { left: 1, session } }, session);
    useRenderedModule();
    await settle();
    useRenderedModule().ask('A calm book for tonight');
    await settle();
    useRenderedModule();
    await settle();
    // The free answers ended, so the next question waits for a sign in.
    tell(ENDED);
    useRenderedModule().ask('And one more?');
    assert.equal(useRenderedModule().pendingQuestion?.text, 'And one more?');
    tab.leave();
    // The visitor signs in on the next page, which goes on with the conversation, and asks there.
    const signedIn: ConnectionState = { status: 'connected', providerName: 'OpenRouter', model: 'm', session,
      account: 'openrouter', signInId: 'first' };
    askedElsewhere(tab.stored, 'A funny book', { key: INLINE,
      fields: { account: 'openrouter', signInId: 'first', free: undefined } });

    // The client reads the sign in again as the page comes back, before the chat does.
    tell(signedIn);
    tab.giveBack();
    const back = useRenderedModule();
    await settle();
    assert.equal(back.pendingQuestion, null, 'a sign in the page did not see start drops the question');
    assert.deepEqual(questions(back.turns), ['A calm book for tonight', 'A funny book']);
    tab.leave();
    const kept = keptIn(tab.stored, INLINE);
    assert.deepEqual(questions(kept.turns), ['A calm book for tonight', 'A funny book']);
    assert.equal(kept.account, 'openrouter');
  });

// pageOfEndingFreeAnswers opens a page whose free answers end as their tool ran, so the turn waits for the visitor's
// AI. It returns the AI Wallet that answers the page once it connects, and `tell`.
function pageOfEndingFreeAnswers() {
  const search = { id: 's1', name: 'search_books', arguments: { mood: 'calm' } };
  const free: ProviderSession = {
    providerId: 'tensorpass',
    model: 'm',
    chat: async (request) => {
      if (request.messages.at(-1)?.role !== 'tool') {
        return { message: { role: 'assistant', content: '', toolCalls: [search] }, finishReason: 'toolCalls',
          model: 'm' };
      }
      tell(ENDED);
      throw Object.assign(new Error('The free answers ended.'), { code: 'free_used' });
    },
  };
  const tell = openPage({ status: 'noWallet', free: { left: 1, session: free } }, free);
  return { wallet: countingSession(), tell };
}

test('a free answer that waited for the visitor\'s AI is not continued once Back gives its page back', async (t) => {
  const tab = openTab(t);
  const { wallet, tell } = pageOfEndingFreeAnswers();
  useRenderedModule(BOOK_TOOLS);
  await settle();
  useRenderedModule(BOOK_TOOLS).ask('A calm book for tonight');
  await settle();
  await settle();
  assert.equal(useRenderedModule(BOOK_TOOLS).refusal, 'free_used');
  useRenderedModule(BOOK_TOOLS);
  tab.leave();
  // AI Wallet connects the site on the next page, which goes on with the conversation, and the visitor asks there.
  askedElsewhere(tab.stored, 'And one more?', { key: INLINE, fields: { account: null, free: undefined } });

  tab.giveBack();
  // React renders the chat that started again before the wallet's answer reaches the page.
  useRenderedModule(BOOK_TOOLS);
  tell({ status: 'connected', providerName: 'Claude', model: 'm', session: wallet.session });
  await settle();
  assert.equal(wallet.requests.length, 0, 'the turn that waited is not continued');
  const back = useRenderedModule(BOOK_TOOLS);
  await settle();
  assert.deepEqual(questions(back.turns), ['A calm book for tonight', 'And one more?']);
  tab.leave();
  assert.deepEqual(questions(keptIn(tab.stored, INLINE).turns), ['A calm book for tonight', 'And one more?']);
});

test('a page Back gives back with the conversation the tab kept as it went goes on with the turn that waited',
  async (t) => {
    const tab = openTab(t);
    const { wallet, tell } = pageOfEndingFreeAnswers();
    useRenderedModule(BOOK_TOOLS);
    await settle();
    useRenderedModule(BOOK_TOOLS).ask('A calm book for tonight');
    await settle();
    await settle();
    assert.equal(useRenderedModule(BOOK_TOOLS).refusal, 'free_used');
    useRenderedModule(BOOK_TOOLS);
    // The visitor goes to a page of another site, where the tab keeps nothing under the chat's key, and comes Back.
    tab.leave();
    tab.giveBack();
    useRenderedModule(BOOK_TOOLS);
    tell({ status: 'connected', providerName: 'Claude', model: 'm', session: wallet.session });
    await settle();
    await settle();
    assert.equal(wallet.requests.length, 1, 'the turn that waited goes on with AI Wallet');
    const back = useRenderedModule(BOOK_TOOLS);
    assert.deepEqual(back.turns.map(({ question, answer: text }) => [question, text]),
      [['A calm book for tonight', 'You asked 1 questions.']]);
  });
