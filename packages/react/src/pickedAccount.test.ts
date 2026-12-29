// The account a visitor picked as the free answers ended (pickedAccount.ts), read from `useAiChat` on the stand-ins of
// React (chatHook.testing.ts): on a new page, the free conversation goes on with that account and with no other.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AiConnect, ConnectionState, WebAccountId } from '@tensorpass/aiconnect';
import { bookSession, cells, connect, runCleanups, useAiChat } from './chatHook.testing.ts';
import { keepPick, PICK_LIFETIME_MS, takePick } from './pickedAccount.ts';
import { conversationKey } from './savedConversation.ts';
import type { UseAiChatOptions } from './useAiChat.ts';

// A page's tab, whose sessionStorage a test reads and writes in the map it returns. The page never goes.
function openTab(t: { after: (cleanup: () => void) => void }): Map<string, string> {
  const values = new Map<string, string>();
  const sessionStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
  Object.assign(globalThis, { window: { sessionStorage, addEventListener() {}, removeEventListener() {} } });
  // The chat leaves the page before the tab goes, so its cleanups find the window they listened on.
  t.after(() => {
    runCleanups();
    Reflect.deleteProperty(globalThis, 'window');
  });
  return values;
}

// Starts a render of the hook from its first cell, as React does once its state changed.
function nextRender(): void {
  runCleanups();
  cells.cursor = 0;
  cells.effects = [];
}

// Renders the hook again and runs the effects of that render.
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

// Lets the settled state the effects wait for arrive.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const options: UseAiChatOptions = { system: 'You answer about books.' };
const SHOP = conversationKey({ variant: 'hook', system: options.system });

// What an earlier page kept, answered by the free answers unless `fields` says otherwise.
const keptBy = (fields: object = {}) => JSON.stringify({
  format: 2,
  account: 'tensorpass',
  free: true,
  open: true,
  turns: [{ question: 'Which book?', answer: 'Try Piranesi.', tools: [] }],
  exchanges: [[{ role: 'user', content: 'Which book?' }, { role: 'assistant', content: 'Try Piranesi.' }]],
  ...fields,
});

// A page in the state `before`, which nothing answers yet unless it says so, and which connects to `account`, null for
// the wallet, once the test calls what this returns.
function unconnectedPage(account: WebAccountId | null, before: ConnectionState = { status: 'noWallet' }) {
  connect(bookSession().session, account ? { account, signInId: 'new' } : {});
  const { client } = cells.context as { client: AiConnect & { state: ConnectionState } };
  const connected = client.state;
  const listeners = new Set<(state: ConnectionState) => void>();
  client.state = before;
  const subscribe = (listener: (next: ConnectionState) => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  Object.assign(client, { settledState: async () => client.state, subscribe });
  return () => [...listeners].forEach((listener) => listener(client.state = connected));
}

// The next page of a visitor who picked `picked` as the free answers ended, in a tab that kept `kept`.
function pageAfterPick(t: { after: (cleanup: () => void) => void }, picked: WebAccountId | null,
  account: WebAccountId | null, kept = keptBy()) {
  const tab = openTab(t);
  tab.set(SHOP, kept);
  keepPick(picked);
  return { tab, connectPage: unconnectedPage(account) };
}

for (const account of [null, 'tensorpass', 'openrouter'] as const) {
  test(`${account ?? 'the wallet'}, picked as the free answers ended, goes on with their conversation on a new page`,
    async (t) => {
      const { tab, connectPage } = pageAfterPick(t, account, account);
      useRenderedChat(options);
      await settle();
      connectPage();
      assert.deepEqual(useRenderedChat(options).turns.map(({ question }) => question), ['Which book?']);
      const kept = JSON.parse(tab.get(SHOP)!) as { account: string | null; free?: boolean };
      assert.equal(kept.account, account, 'the conversation is the account\'s from now on');
      assert.equal(kept.free, undefined);
      assert.equal(takePick(account), false, 'the pick serves once');
    });
}

const REFUSED: { name: string; account?: WebAccountId; kept?: string; later?: number; visitor?: string }[] = [
  { name: 'an account the visitor did not pick', account: 'openrouter' },
  { name: 'the picked account, once the pick is older than a sign in may take', later: PICK_LIFETIME_MS },
  { name: 'the picked account, when another sign in answered the conversation',
    kept: keptBy({ signInId: 'old', free: false }) },
  { name: 'the picked account, when the conversation is another visitor\'s',
    kept: keptBy({ visitor: 'ana' }), visitor: 'ben' },
];
for (const { name, account = 'tensorpass', kept, later = 0, visitor } of REFUSED) {
  test(`${name}, gets none of the conversation`, async (t) => {
    const { tab, connectPage } = pageAfterPick(t, 'tensorpass', account, kept);
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() + later });
    useRenderedChat({ ...options, visitor });
    await settle();
    connectPage();
    assert.deepEqual(useRenderedChat({ ...options, visitor }).turns, []);
    assert.equal(tab.has(SHOP), false, 'the conversation is forgotten');
  });
}

test('New chat forgets the pick', async (t) => {
  openTab(t);
  unconnectedPage(null);
  const chat = useRenderedChat(options);
  await settle();
  keepPick(null);
  chat.reset();
  assert.equal(takePick(null), false);
});

test('a pick whose account answers on the same page is forgotten', async (t) => {
  const tab = openTab(t);
  tab.set(SHOP, keptBy());
  const connectPage = unconnectedPage('tensorpass', { status: 'noWallet', free: { left: 0, ended: 'free_used' } });
  useRenderedChat(options);
  await settle();
  keepPick('tensorpass');
  connectPage();
  assert.equal(takePick('tensorpass'), false);
});

test('a chat that keeps another conversation leaves the pick to the chat of the free one', async (t) => {
  const { tab, connectPage } = pageAfterPick(t, 'tensorpass', 'tensorpass',
    keptBy({ signInId: 'old', free: false }));
  useRenderedChat(options);
  await settle();
  connectPage();
  assert.equal(tab.has(SHOP), false);
  assert.equal(takePick('tensorpass'), true);
});
