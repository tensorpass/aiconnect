// The tasks an `McpToolSource` keeps in the tab belong to one conversation (taskRecord.ts). A call id is unique within
// one conversation alone, so on main at 9d8e164, 23 December 2026, the next conversation of the tab, or another chat of
// the page on the same server, resumed the task an earlier conversation left under the same call id. The records 0.1.26
// kept under the call id alone are read no more.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { McpToolSource } from '../mcpToolSource.ts';
import { withOutcomeNote } from '../outcomeNote.ts';
import type { OutcomeNote } from '../outcomeNote.ts';
import { INTERRUPTED } from '../toolError.ts';
import { hasMcpTask } from './taskRecord.ts';
import { listening, modernTaskServer } from './taskServers.testing.ts';

type Context = { after: (fn: () => void) => void };

// The tab's sessionStorage, a map the test reads, which every source of the test shares, as the pages of a tab do.
function openTab(t: Context): Map<string, string> {
  const values = new Map<string, string>();
  const sessionStorage = {
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
  Object.assign(globalThis, { window: { sessionStorage } });
  t.after(() => Reflect.deleteProperty(globalThis, 'window'));
  return values;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

// The signal of a page that the test leaves as it ends, so its wait for a task stops without cancelling it.
function pageLeftAtEnd(t: Context): AbortSignal {
  const page = new AbortController();
  t.after(() => page.abort(new Error('The chat left the page')));
  return page.signal;
}

// A page of the tab that started the call `call_0` of the conversation `conversationId` as a task, then went.
async function leftTask(t: Context, conversationId?: string) {
  const server = modernTaskServer();
  const url = await listening(server.http, t);
  const before = new McpToolSource(url);
  await before.listTools();
  const options = { callId: 'call_0', signal: pageLeftAtEnd(t), ...(conversationId && { conversationId }) };
  void before.callTool('report', {}, options).catch(() => {});
  await server.created;
  await settle();
  return { url, before };
}

test('the task one conversation left answers no call of another conversation with the same call id', async (t) => {
  const tab = openTab(t);
  const { url } = await leftTask(t, 'first-visitor-chat');
  const next = new McpToolSource(url);
  assert.equal(next.resume('report', 'call_0', { conversationId: 'next-visitor-chat' }), null);
  assert.equal(next.resume('report', 'call_0'), null, 'a call of no conversation finds none either');
  assert.equal(tab.size, 1, 'the first conversation keeps its task');
});

test('a call of no conversation records no task, so a loop of another one that shares the source resumes none',
  async (t) => {
    const tab = openTab(t);
    const { before } = await leftTask(t);
    assert.equal(tab.size, 0);
    const held = before.resume('report', 'call_0', { signal: pageLeftAtEnd(t) });
    held?.catch(() => {});
    assert.equal(held, null);
  });

test('a record 0.1.26 kept under the call id alone is dropped as the source starts and resumes nothing', async (t) => {
  const tab = openTab(t);
  const server = modernTaskServer();
  const url = await listening(server.http, t);
  tab.set(`aiconnect:mcp-task:${url}:call_0`, 'task-1');
  tab.set('aiconnect:mcp-task:https://other.example/mcp:call_0', 'task-9');
  const source = new McpToolSource(url);
  assert.deepEqual([...tab.keys()], ['aiconnect:mcp-task:https://other.example/mcp:call_0'],
    'the source drops the records of its own server');
  assert.equal(source.resume('report', 'call_0', { conversationId: 'next-visitor-chat' }), null);
  assert.equal(source.resume('report', 'call_0'), null);
  assert.equal(server.runs(), 0);
});

test('forgetting a conversation drops the tasks the tab kept for it and keeps the others', async (t) => {
  const { forgetConversationTasks } = await import('./taskRecord.ts');
  const tab = openTab(t);
  await leftTask(t, 'first-visitor-chat');
  await leftTask(t, 'returns-desk-chat');
  assert.equal(tab.size, 2);
  forgetConversationTasks('first-visitor-chat');
  assert.deepEqual([...tab.keys()].map((key) => key.split(':')[2]), ['returns-desk-chat']);
});

test('the tab says without a source whether it holds a task, for the call of one conversation on one server',
  async (t) => {
    openTab(t);
    const { url } = await leftTask(t, 'first-visitor-chat');
    const call = { callId: 'call_0', conversationId: 'first-visitor-chat' };
    assert.equal(hasMcpTask(url, call), true);
    assert.equal(hasMcpTask(new URL(url), call), true);
    assert.equal(hasMcpTask(url, { ...call, callId: 'call_1' }), false);
    assert.equal(hasMcpTask(url, { ...call, conversationId: 'next-visitor-chat' }), false);
    assert.equal(hasMcpTask('https://other.example/mcp', call), false);
    Object.assign(globalThis, { location: { href: new URL('/books/7', url).href } });
    t.after(() => Reflect.deleteProperty(globalThis, 'location'));
    assert.equal(hasMcpTask('/mcp', call), true, 'a relative address reads as the source reads it');
  });

test('a source given a relative address records its task where the tab is asked for it', async (t) => {
  openTab(t);
  const server = modernTaskServer();
  const url = await listening(server.http, t);
  Object.assign(globalThis, { location: { href: new URL('/books/7', url).href } });
  t.after(() => Reflect.deleteProperty(globalThis, 'location'));
  const call = { callId: 'call_0', conversationId: 'first-visitor-chat' };
  const source = new McpToolSource('/mcp', 'reports', { announce: false });
  await source.listTools();
  void source.callTool('report', {}, { ...call, signal: pageLeftAtEnd(t) }).catch(() => {});
  await server.created;
  const deadline = Date.now() + 5_000;
  while (!hasMcpTask('/mcp', call) && Date.now() < deadline) {
    await settle();
  }
  assert.equal(hasMcpTask('/mcp', call), true);
  assert.equal(hasMcpTask(url, call), true);
});

test('a held call whose server the page cannot reach reads as interrupted, since its task had started', async (t) => {
  openTab(t);
  const { url } = await leftTask(t, 'first-visitor-chat');
  const options = { conversationId: 'first-visitor-chat' };
  const answering = (fetch: typeof globalThis.fetch) => new McpToolSource(url, 'reports', { announce: false, fetch });
  const restarting = answering(async () => new Response('Service Unavailable', { status: 503 }));
  assert.equal(await restarting.resume('report', 'call_0', options), INTERRUPTED, 'a server that restarts');
  const offline = () => answering(async () => {
    throw new TypeError('fetch failed');
  });
  const note: OutcomeNote = { outcome: 'completed' };
  assert.equal(await offline().resume('report', 'call_0', withOutcomeNote(options, note)), INTERRUPTED,
    'a network that is down');
  assert.equal(note.outcome, undefined, 'the source marks that the outcome is unknown');
  const stopped = { ...options, signal: AbortSignal.abort() };
  await assert.rejects(async () => offline().resume('report', 'call_0', stopped), 'a call the visitor stopped');
});

test('a page with no storage, a blocked one or an address that is none holds no task and throws nothing', (t) => {
  const call = { callId: 'call_0', conversationId: 'first-visitor-chat' };
  assert.equal(hasMcpTask('https://shop.example/mcp', call), false, 'a server render');
  const refused = () => {
    throw new DOMException('The operation is insecure.', 'SecurityError');
  };
  Object.assign(globalThis, { window: { sessionStorage: { getItem: refused } } });
  t.after(() => Reflect.deleteProperty(globalThis, 'window'));
  assert.equal(hasMcpTask('https://shop.example/mcp', call), false, 'a browser that blocks the storage');
  Object.assign(globalThis, {
    window: { sessionStorage: { getItem: () => 'task-1' } }, location: { href: 'about:srcdoc' },
  });
  t.after(() => Reflect.deleteProperty(globalThis, 'location'));
  assert.equal(hasMcpTask('/mcp', call), false, 'an address with nothing to resolve against');
});
