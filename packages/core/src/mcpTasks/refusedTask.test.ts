// A task an earlier page started, whose card comes back after a reload and is declined or left to expire. The visitor
// approved the action once and the server ran it, so the model never reads that it did not run: it reads the result of
// a task that ended, and an unknown outcome for one that still works, which the server is then asked to cancel.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { ConversationApproval } from '../approval/approvalGate.ts';
import { McpToolSource } from '../mcpToolSource.ts';
import { runConversation } from '../toolLoop.ts';
import type { ChatMessage, ProviderSession } from '../types.ts';
import { legacyTaskServer, listening, modernTaskServer } from './taskServers.testing.ts';

const CHAT = { conversationId: 'orders' };
const LEFT: ChatMessage[] = [
  { role: 'user', content: 'Order A1' },
  { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'report', arguments: {} }] },
];
const CARD_MS = 400;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The tab's sessionStorage, which the page that started the task and the next one share.
function openTab(t: TestContext): void {
  const values = new Map<string, string>();
  const sessionStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
  Object.assign(globalThis, { window: { sessionStorage } });
  t.after(() => Reflect.deleteProperty(globalThis, 'window'));
}

// What the model reads on the next page once the card of the call ended with `ask`.
async function readAfterReload(url: string, ask: ConversationApproval['ask']): Promise<string> {
  const reads: string[] = [];
  const session: ProviderSession = {
    providerId: 'p',
    model: 'm',
    chat: async ({ messages }) => {
      reads.push(String(messages.at(-1)!.content));
      return { message: { role: 'assistant', content: 'Done.' }, finishReason: 'stop', model: 'm' };
    },
  };
  const approval: ConversationApproval = { policy: { mode: 'ask', timeoutMs: CARD_MS }, ask };
  await runConversation({ ...CHAT, session, messages: LEFT, tools: new McpToolSource(url), approval });
  return reads[0];
}

const SERVERS = { '2025-11-25': legacyTaskServer, '2026-07-28': modernTaskServer };
const CARDS: Record<string, ConversationApproval['ask']> = {
  declined: () => pause(CARD_MS / 2).then(() => 'decline'),
  'left to expire': () => new Promise(() => {}),
};

for (const [revision, taskServer] of Object.entries(SERVERS)) {
  for (const [ending, ask] of Object.entries(CARDS)) {
    for (const finished of [true, false]) {
      const state = finished ? 'finished' : 'working';
      test(`${revision}: a ${state} task whose card is ${ending} never reads as one that did not run`, async (t) => {
        openTab(t);
        const server = taskServer();
        const url = await listening(server.http, t);
        const before = new McpToolSource(url);
        await before.listTools();
        const page = new AbortController();
        before.callTool('report', {}, { ...CHAT, callId: 'c1', signal: page.signal }).catch(() => {});
        await server.created;
        await pause(50);
        page.abort(new Error('The page loads again'));
        if (finished) {
          server.finish('Order #7 is placed.');
        }

        const read = await readAfterReload(url, ask);
        assert.doesNotMatch(read, /did not run/);
        assert.match(read, finished ? /^Order #7 is placed\./ : /^Tool error: .*outcome is unknown/);
        assert.match(read, /was not approved/);
        assert.equal(server.runs(), 1);
        await pause(50);
        assert.equal(server.cancels().length, finished ? 0 : 1, 'a task that still works is cancelled');
      });
    }
  }
}
