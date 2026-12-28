// A page that takes a call's task back holds its result in memory until the conversation loop reads it, while the tool
// list still loads or the call's approval card waits. A reload then fires no abort. On main at 24311fb, 28 December
// 2026, the task left the tab's record as its result arrived, so the next page found neither. The record keeps the task
// until the loop read the result (readNotice.ts).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ConversationApproval } from '../approval/approvalGate.ts';
import { createApprovalMemory } from '../approval/approvalMemory.ts';
import { McpToolSource } from '../mcpToolSource.ts';
import { withReadNotice } from '../readNotice.ts';
import type { ReadNotice } from '../readNotice.ts';
import { runConversation } from '../toolLoop.ts';
import type { ChatMessage, ProviderSession } from '../types.ts';
import { forgetConversationTasks } from './taskRecord.ts';
import { legacyTaskServer, listening, modernTaskServer } from './taskServers.testing.ts';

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

const PAGE_LEFT = new Error('The chat left the page');
const HELD = { callId: 'call_0', conversationId: 'visitor-chat' };
const SERVERS = { '2025-11-25': legacyTaskServer, '2026-07-28': modernTaskServer };

// A tab whose page started the call `call_0` as a task on a server of `revision`, then went. `resume` is the next
// page's, on a source of its own.
async function heldTask(t: Context, revision: keyof typeof SERVERS) {
  const tab = openTab(t);
  const server = SERVERS[revision]();
  const url = await listening(server.http, t);
  const first = new McpToolSource(url);
  await first.listTools();
  const page = new AbortController();
  void first.callTool('report', {}, { ...HELD, signal: page.signal }).catch(() => {});
  const taskId = await server.created;
  while (tab.size === 0) {
    await settle();
  }
  page.abort(PAGE_LEFT);
  await settle();
  assert.deepEqual([...tab.values()], [taskId], 'the page left its task in the tab');
  const next = new McpToolSource(url);
  const resume = (signal?: AbortSignal) => next.resume('report', 'call_0', { ...HELD, signal });
  return { tab, server, url, taskId, next, resume };
}

const LEFT_CALL: ChatMessage[] = [
  { role: 'user', content: 'Build the report' },
  { role: 'assistant', content: '', toolCalls: [{ id: 'call_0', name: 'report', arguments: {} }] },
];

// Runs the loop on the conversation the earlier page left, until the model is asked, which never answers. Gives the
// results that request carries.
async function modelAnswering(tools: McpToolSource, signal: AbortSignal): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const session: ProviderSession = { providerId: 'p', model: 'm', chat: (request) => {
      resolve(request.messages.filter(({ role }) => role === 'tool').map(({ content }) => String(content)));
      return new Promise(() => {});
    } };
    runConversation({ session, tools, messages: LEFT_CALL, conversationId: 'visitor-chat', signal }).catch(reject);
  });
}

// A page that took the task back and has its result, which its run cannot read yet: the tool list still loads, or the
// approval card of the call waits.
async function unread(t: Context, revision: keyof typeof SERVERS, wait: 'tool list' | 'approval card') {
  const held = await heldTask(t, revision);
  const { next, server } = held;
  let failList: (error: Error) => void = () => {};
  if (wait === 'tool list') {
    next.listTools = () => new Promise((_resolve, reject) => {
      failList = reject;
    });
  }
  let arrived: ReturnType<McpToolSource['resume']> = null;
  const { resume } = McpToolSource.prototype;
  next.resume = (...asked) => {
    arrived = resume.apply(next, asked);
    return arrived;
  };
  let cardShown: () => void = () => {};
  const card = new Promise<void>((resolve) => {
    cardShown = resolve;
  });
  const approval: ConversationApproval = { policy: { mode: 'ask' }, memory: createApprovalMemory(), ask: () => {
    cardShown();
    return new Promise(() => {});
  } };
  const session: ProviderSession = { providerId: 'p', model: 'm', chat: () => new Promise(() => {}) };
  const run = new AbortController();
  const ended = runConversation({ session, tools: next, approval, messages: LEFT_CALL, conversationId: 'visitor-chat',
    signal: run.signal });
  ended.catch(() => {});
  t.after(() => run.abort(PAGE_LEFT));
  server.finish('Report: 12 pages');
  if (wait === 'approval card') {
    await card;
  }
  assert.equal(await arrived, 'Report: 12 pages');
  return { ...held, run, ended, failList };
}

// What a wait gives within 5 seconds: `aborted` once it rejects.
const ending = (wait: Promise<unknown> | null) => Promise.race([
  wait!.then(() => 'answered', () => 'aborted'),
  new Promise((resolve) => setTimeout(resolve, 5_000, 'still waiting after 5 seconds').unref()),
]);

for (const revision of ['2025-11-25', '2026-07-28'] as const) {
  // A reload fires no abort, so the tab must hold the task for as long as the page alone holds its result.
  for (const wait of ['tool list', 'approval card'] as const) {
    test(`${revision}: a page reloaded while its ${wait} waits leaves an unread result to the next page`, async (t) => {
      const { tab, server, url, taskId } = await unread(t, revision, wait);
      assert.deepEqual([...tab.values()], [taskId], 'the task stays while its result is unread');
      const read = await modelAnswering(new McpToolSource(url), new AbortController().signal);
      assert.equal(read.length, 1);
      assert.match(read[0], /Report: 12 pages/);
      assert.equal(tab.size, 0, 'the task goes once its result is read');
      assert.deepEqual({ runs: server.runs(), cancels: server.cancels().length }, { runs: 1, cancels: 0 });
    });

    test(`${revision}: a Stop while the ${wait} waits leaves no task behind, its result unread`, async (t) => {
      const { tab, run } = await unread(t, revision, wait);
      run.abort();
      assert.equal(tab.size, 0);
    });

    test(`${revision}: a page that leaves while its ${wait} waits brings no forgotten task back`, async (t) => {
      const { tab, run } = await unread(t, revision, wait);
      forgetConversationTasks('visitor-chat');
      run.abort(PAGE_LEFT);
      assert.equal(tab.size, 0);
    });
  }

  test(`${revision}: a run whose tool list fails leaves an unread result to the next run`, async (t) => {
    const { tab, taskId, next, ended, failList } = await unread(t, revision, 'tool list');
    failList(new Error('503'));
    await assert.rejects(ended);
    assert.deepEqual([...tab.values()], [taskId]);
    delete (next as Partial<McpToolSource>).listTools;
    assert.match((await modelAnswering(next, new AbortController().signal))[0], /Report: 12 pages/);
    assert.equal(tab.size, 0);
  });

  for (const [how, reason] of [['the page left', PAGE_LEFT], ['Stop', undefined]] as const) {
    test(`${revision}: ${how} while the model answers a resumed result leaves no task behind`, async (t) => {
      const { tab, server, next, resume } = await heldTask(t, revision);
      server.finish('Report: 12 pages');
      const run = new AbortController();
      const read = await modelAnswering(next, run.signal);
      assert.equal(read.length, 1);
      assert.match(read[0], /Report: 12 pages/);
      run.abort(reason);
      await settle();
      assert.equal(tab.size, 0);
      assert.equal(resume(), null, 'the next page finds nothing to resume');
      assert.deepEqual({ runs: server.runs(), cancels: server.cancels().length }, { runs: 1, cancels: 0 });
    });
  }

  test(`${revision}: a page that leaves once its conversation was forgotten brings no task back`, async (t) => {
    const { tab, resume } = await heldTask(t, revision);
    const run = new AbortController();
    const wait = resume(run.signal);
    await settle();
    forgetConversationTasks('visitor-chat');
    run.abort(PAGE_LEFT);
    assert.equal(await ending(wait), 'aborted');
    assert.equal(tab.size, 0);
  });

  // The chat keeps the newest turns of a long conversation alone (savedConversation.ts of the React package), so a
  // later call may use the id of one the conversation no longer holds.
  test(`${revision}: a result the model read answers no later call that reuses the call's id`, async (t) => {
    const { server, url, next } = await heldTask(t, revision);
    server.finish('Report: 12 pages');
    assert.match((await modelAnswering(next, new AbortController().signal))[0], /Report: 12 pages/);
    const later = await modelAnswering(new McpToolSource(url), new AbortController().signal);
    assert.match(later[0], /This action was interrupted/);
  });

  test(`${revision}: reading one task's result leaves a later task of the same call id in the tab`, async (t) => {
    const { tab, server, next } = await heldTask(t, revision);
    const run = new AbortController();
    const notice: ReadNotice = {};
    const wait = next.resume('report', 'call_0', withReadNotice({ ...HELD, signal: run.signal }, notice));
    server.finish('Report: 12 pages');
    await wait;
    const [key] = tab.keys();
    tab.set(key, 'a later task');
    notice.onRead?.();
    run.abort();
    assert.deepEqual([...tab.values()], ['a later task']);
  });

  test(`${revision}: the task stays until the page's hook has the result, and for a hook that throws`, async (t) => {
    const { tab, server, taskId, next } = await heldTask(t, revision);
    server.finish('Report: 12 pages');
    const session: ProviderSession = { providerId: 'p', model: 'm', chat: () => new Promise(() => {}) };
    const onToolResult = () => {
      assert.deepEqual([...tab.values()], [taskId]);
      throw new Error('The page could not save the result');
    };
    await assert.rejects(runConversation({ session, tools: next, messages: LEFT_CALL, conversationId: 'visitor-chat',
      onToolResult }), /could not save/);
    assert.deepEqual([...tab.values()], [taskId]);
  });

  test(`${revision}: a task that failed is read as a tool error once and leaves nothing behind`, async (t) => {
    const { tab, server, next } = await heldTask(t, revision);
    server.fail('The printer is out of paper');
    const read = await modelAnswering(next, new AbortController().signal);
    assert.equal(read.length, 1);
    assert.match(read[0], /out of paper/);
    assert.equal(tab.size, 0);
  });
}

test('a Stop that came before the resume leaves no task behind', async (t) => {
  const { tab, next } = await heldTask(t, '2025-11-25');
  const run = new AbortController();
  run.abort();
  next.resume('report', 'call_0', withReadNotice({ ...HELD, signal: run.signal }, {}))?.catch(() => {});
  assert.equal(tab.size, 0);
});
