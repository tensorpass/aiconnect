// What a page the browser prerenders does with the conversation the tab keeps (useKeptConversation.ts), read from
// `useAiChat` on the stand-ins of React (chatHook.testing.ts). Such a page starts on a copy of the tab's
// sessionStorage, and gets the tab's own as the visitor opens it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ToolSource } from '@tensorpass/aiconnect';
import { conversationKey } from './savedConversation.ts';
import type { ChatTurn, UseAiChatOptions } from './useAiChat.ts';
import { bookSession, cells, connect, runCleanups, useAiChat } from './chatHook.testing.ts';

const system = 'You answer about books.';
const SHOP = conversationKey({ variant: 'hook', system });

// The record of a conversation with these questions, as an earlier page of the tab kept it.
const keptWith = (...asked: string[]) => JSON.stringify({
  format: 2,
  account: null,
  open: true,
  turns: asked.map((question) => ({ question, answer: 'Try Piranesi.', tools: [] })),
  exchanges: asked.map((question) => [
    { role: 'user', content: question }, { role: 'assistant', content: 'Try Piranesi.' },
  ]),
});

// The record of a conversation the visitor left while its only call ran.
const keptWaiting = JSON.stringify({
  format: 2,
  account: null,
  open: true,
  turns: [{ question: 'Is it in stock?', answer: '', tools: [{ name: 'check_stock', arguments: {} }] }],
  exchanges: [[
    { role: 'user', content: 'Is it in stock?' },
    { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'check_stock', arguments: {} }] },
  ]],
});

// A page the browser prerenders while the tab keeps `copy`. `open` shows it to the visitor once the tab keeps
// `current`, and `go` leaves it. `kept` reads the record the page sees.
function prerenderedPage(t: { after: (cleanup: () => void) => void }, copy: string | null) {
  let record = copy;
  const sessionStorage = {
    getItem: (key: string) => (key === SHOP ? record : null),
    setItem: (key: string, value: string) => void (key === SHOP && (record = value)),
    removeItem: (key: string) => void (key === SHOP && (record = null)),
  };
  const window = Object.assign(new EventTarget(), { sessionStorage });
  const document = Object.assign(new EventTarget(), { prerendering: true });
  Object.assign(globalThis, { window, document });
  t.after(() => {
    runCleanups();
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'document');
  });
  return {
    open: (current: string | null) => {
      record = current;
      document.prerendering = false;
      document.dispatchEvent(new Event('prerenderingchange'));
    },
    go: () => window.dispatchEvent(new Event('pagehide')),
    kept: () => record,
  };
}

// Starts a render of the hook from its first cell, as React does once its state changed.
function nextRender(): void {
  runCleanups();
  cells.cursor = 0;
  cells.effects = [];
}

// Renders the hook again and runs the effects of that render.
function useRenderedChat(options: UseAiChatOptions = { system }) {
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

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const questions = (turns: ChatTurn[]) => turns.map(({ question }) => question);

test('a prerendered page shows the conversation as the tab keeps it once the visitor opens the page', async (t) => {
  const page = prerenderedPage(t, keptWith('Which book?'));
  connect(bookSession().session);
  useRenderedChat();
  await settle();
  assert.deepEqual(questions(useRenderedChat().turns), [], 'the hidden page takes nothing back');
  page.open(keptWith('Which book?', 'And another one?'));
  useRenderedChat();
  await settle();
  assert.deepEqual(questions(useRenderedChat().turns), ['Which book?', 'And another one?']);
});

test('a visitor who only passes through a prerendered page keeps the conversation', async (t) => {
  const page = prerenderedPage(t, null);
  connect(bookSession().session);
  useRenderedChat();
  await settle();
  page.open(keptWith('Which book?'));
  useRenderedChat();
  await settle();
  useRenderedChat();
  await settle();
  page.go();
  const { turns } = JSON.parse(page.kept() ?? '{"turns":[]}') as { turns: ChatTurn[] };
  assert.deepEqual(questions(turns), ['Which book?']);
});

test('a conversation forgotten with New chat stays forgotten on a page prerendered before', async (t) => {
  const page = prerenderedPage(t, keptWith('Which book?'));
  connect(bookSession().session);
  useRenderedChat();
  await settle();
  page.open(null);
  useRenderedChat();
  await settle();
  assert.deepEqual(questions(useRenderedChat().turns), []);
  page.go();
  assert.equal(page.kept(), null);
});

test('a prerendered page resumes a waiting call only once the visitor opens it', async (t) => {
  const page = prerenderedPage(t, keptWaiting);
  const { session, requests } = bookSession('It is in stock.');
  connect(session);
  const resumed: string[] = [];
  const tools: ToolSource = {
    listTools: async () => [{ name: 'check_stock', inputSchema: { type: 'object' } }],
    callTool: async () => 'in stock',
    resume: (_name, callId) => {
      resumed.push(callId);
      return Promise.resolve('in stock');
    },
  };
  useRenderedChat({ system, tools });
  await settle();
  useRenderedChat({ system, tools });
  await settle();
  assert.deepEqual(resumed, [], 'the hidden page leaves the call to the page the visitor is on');
  assert.equal(requests.length, 0);
  page.open(keptWaiting);
  useRenderedChat({ system, tools });
  await settle();
  useRenderedChat({ system, tools });
  await settle();
  assert.equal(resumed.length, 1);
});
