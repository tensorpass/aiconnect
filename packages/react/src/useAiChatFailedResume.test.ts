// A page that takes back a call its server still runs as a task, and whose tool list does not load: the turn fails, and
// the task's result must still reach the conversation, on Try again or on the page after it. The chat, the conversation
// loop and `McpToolSource` are the real ones, over HTTP with the local task servers of the core's tests, one per MCP
// revision. React and the model are stand-ins (chatHook.testing.ts), and so is the 503 that `tools/list` gets.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { ChatRequest, ChatResponse, ToolCall, ToolSource } from '@tensorpass/aiconnect';
import { McpToolSource } from '@tensorpass/aiconnect';
import { legacyTaskServer, listening, modernTaskServer } from '../../core/src/mcpTasks/taskServers.testing.ts';
import type { TaskServer } from '../../core/src/mcpTasks/taskServers.testing.ts';
import { answer, cells, connect, runCleanups, useModuleCells } from './chatHook.testing.ts';
import { INTERRUPTED_RESULT } from './interruptedCalls.ts';
import type { AnswerFailure } from './chatRun.ts';

const SYSTEM = 'You build reports.';
const REPORT: ToolCall = { id: 'r1', name: 'report', arguments: {} };
const RECORD = 'aiconnect:task:';
const SERVERS = { '2025-11-25': legacyTaskServer, '2026-07-28': modernTaskServer };

// The tab, whose sessionStorage outlives its pages.
function openTab(t: TestContext): Map<string, string> {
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
  Object.assign(globalThis, { window: { sessionStorage, addEventListener() {}, removeEventListener() {} } });
  t.after(() => {
    runCleanups();
    Reflect.deleteProperty(globalThis, 'window');
  });
  return values;
}

const recordsOf = (tab: Map<string, string>) => [...tab.keys()].filter((key) => key.startsWith(RECORD));

// Waits until `ready` holds, and fails after 5 seconds.
async function until(ready: () => boolean, what: string): Promise<void> {
  for (const end = Date.now() + 5_000; !ready();) {
    assert.ok(Date.now() < end, `waited 5 seconds until ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

// How the page's `tools/list` fails: how many times, and how long each 503 takes.
interface ListFaults {
  left: number;
  delayMs?: number;
}

// The network of the pages: the methods they sent, with a 503 in place of the lists `faults` still holds.
function network(faults: ListFaults) {
  const methods: string[] = [];
  const answered: string[] = [];
  const fetchWithFaults: typeof fetch = async (input, init) => {
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) as { method?: string } : {};
    methods.push(body.method ?? '');
    if (body.method === 'tools/list' && faults.left > 0) {
      faults.left -= 1;
      await new Promise((resolve) => setTimeout(resolve, faults.delayMs ?? 0));
      return new Response('Service Unavailable', { status: 503 });
    }
    const response = await fetch(input, init);
    answered.push(body.method ?? '');
    return response;
  };
  return { methods, answered, fetch: fetchWithFaults };
}

// Loads a page of the tab whose model answers with `play`, and keeps every request that reaches the model.
function openPage(tools: ToolSource, play: (request: ChatRequest) => ChatResponse | Promise<ChatResponse>) {
  const requests: ChatRequest[] = [];
  connect({ providerId: 'aiwallet', model: 'm', chat: async (request) => {
    requests.push(request);
    return play(request);
  } });
  const useRender = () => {
    runCleanups();
    cells.cursor = 0;
    cells.effects = [];
    const page = useModuleCells({ system: SYSTEM, tools });
    for (const effect of cells.effects) {
      const cleanup = effect();
      if (typeof cleanup === 'function') {
        cells.cleanups.push(cleanup as () => void);
      }
    }
    return page;
  };
  return { requests, render: useRender };
}

type Page = ReturnType<typeof openPage>;

const failureOf = () => cells.values.find((value): value is AnswerFailure => (
  typeof value === 'object' && value !== null && 'cause' in value && 'code' in value));

const resultsIn = (request: ChatRequest) => request.messages.filter(({ role }) => role === 'tool')
  .map(({ content }) => String(content));

const callIn = (tab: Map<string, string>) => [...tab.values()].some((value) => value.includes('"toolCalls"'));

// Opens the page after the one that started the task, renders it until it takes the conversation back, and waits
// until `ready`.
async function openNextPage(tools: ToolSource, ready: (page: Page) => boolean, what: string,
  play: Parameters<typeof openPage>[1] = (request) => answer(request, 'Here is the report.')): Promise<Page> {
  const page = openPage(tools, play);
  page.render();
  await new Promise((resolve) => setTimeout(resolve, 0));
  page.render();
  await until(() => ready(page), what);
  return page;
}

// The requests that wait for a task's result, on either revision, and those for the tool list.
const waitsIn = (methods: string[]) => methods.filter((method) => (
  method === 'tasks/result' || method === 'subscriptions/listen')).length;
const listsIn = (methods: string[]) => methods.filter((method) => method === 'tools/list').length;

const listFailed = () => failureOf() !== undefined;
const modelAsked = (page: Page) => page.requests.length > 0;

// A tab whose first page asked for the report, which the server runs as a task, and left while it ran.
async function leftRunning(t: TestContext, revision: keyof typeof SERVERS) {
  const tab = openTab(t);
  const server: TaskServer = SERVERS[revision]();
  const url = await listening(server.http, t);
  const faults: ListFaults = { left: 0 };
  const pages = network(faults);
  const source = () => new McpToolSource(url, 'Reports', { fetch: pages.fetch });
  const asking: ChatResponse = { message: { role: 'assistant', content: 'Building.', toolCalls: [REPORT] },
    finishReason: 'toolCalls', model: 'm' };
  const first = openPage(source(), () => asking);
  first.render();
  await new Promise((resolve) => setTimeout(resolve, 0));
  void first.render().chat.send('Build the report');
  await until(() => recordsOf(tab).length === 1 && callIn(tab), 'the task started');
  runCleanups();
  return { tab, server, faults, source, methods: pages.methods, answered: pages.answered };
}

// Presses Try again and waits until the page has its tool list and waits for the task. Returns the chat of that render:
// another render runs the cleanups of the effects, which leave the page on these stand-ins.
async function tryAgainWaiting(page: Page, { methods, answered }: { methods: string[]; answered: string[] }) {
  const before = { waits: waitsIn(methods), lists: listsIn(answered) };
  const { chat, continueTurn } = page.render();
  void continueTurn();
  await until(() => waitsIn(methods) > before.waits && listsIn(answered) > before.lists, 'the page waits for the task');
  await new Promise((resolve) => setTimeout(resolve, 20));
  return chat;
}

// The model read the task's own result once, and the server ran the tool once, on one `tools/call`.
function assertRecovered(page: Page, server: TaskServer, methods: string[]): void {
  const read = resultsIn(page.requests[0]);
  assert.equal(read.length, 1);
  assert.match(read[0], /Report: 12 pages/);
  assert.equal(server.runs(), 1, 'the tool ran once');
  assert.equal(methods.filter((method) => method === 'tools/call').length, 1, 'one tools/call was sent');
  assert.deepEqual(server.cancels(), []);
}

for (const revision of ['2025-11-25', '2026-07-28'] as const) {
  test(`${revision}: a page whose tool list loads reads the task's result`, async (t) => {
    const { server, source, methods } = await leftRunning(t, revision);
    server.finish('Report: 12 pages');
    assertRecovered(await openNextPage(source(), modelAsked, 'the model was asked'), server, methods);
  });

  test(`${revision}: Try again reads the result of a task that ended after the tool list failed`, async (t) => {
    const { server, faults, source, methods } = await leftRunning(t, revision);
    faults.left = 1;
    const page = await openNextPage(source(), listFailed, 'the list failed');
    assert.equal(page.requests.length, 0);
    server.finish('Report: 12 pages');
    void page.render().continueTurn();
    await until(() => modelAsked(page), 'the model was asked');
    assertRecovered(page, server, methods);
  });

  test(`${revision}: Try again reads a result that came before the tool list failed`, async (t) => {
    const { server, faults, source, methods } = await leftRunning(t, revision);
    server.finish('Report: 12 pages');
    Object.assign(faults, { left: 1, delayMs: 300 });
    const page = await openNextPage(source(), listFailed, 'the list failed');
    void page.render().continueTurn();
    await until(() => modelAsked(page), 'the model was asked');
    assertRecovered(page, server, methods);
  });

  test(`${revision}: the page after one whose tool list failed reads the task's result`, async (t) => {
    const { server, faults, source, methods } = await leftRunning(t, revision);
    faults.left = 1;
    await openNextPage(source(), listFailed, 'the list failed');
    server.finish('Report: 12 pages');
    assertRecovered(await openNextPage(source(), modelAsked, 'the model was asked'), server, methods);
  });

  test(`${revision}: a page left while Try again waits leaves the task to the next page`, async (t) => {
    const { server, faults, source, methods, answered } = await leftRunning(t, revision);
    faults.left = 1;
    const page = await openNextPage(source(), listFailed, 'the list failed');
    await tryAgainWaiting(page, { methods, answered });
    runCleanups();
    server.finish('Report: 12 pages');
    assertRecovered(await openNextPage(source(), modelAsked, 'the model was asked'), server, methods);
  });

  test(`${revision}: reloads after a recovery, mid answer and later, find the result and no task`, async (t) => {
    const { tab, server, source, methods } = await leftRunning(t, revision);
    server.finish('Report: 12 pages');
    const page = await openNextPage(source(), modelAsked, 'the model was asked', () => new Promise(() => {}));
    assertRecovered(page, server, methods);
    assert.deepEqual(recordsOf(tab), []);
    const waits = waitsIn(methods);
    for (const visit of ['mid answer', 'once more']) {
      runCleanups();
      assert.deepEqual(recordsOf(tab), [], `left ${visit}`);
      const next = await openNextPage(source(), () => callIn(tab), 'the tab has the conversation');
      await next.render().chat.send('How long is it?');
      assert.equal(resultsIn(next.requests[0]).length, 1);
      assert.match(resultsIn(next.requests[0])[0], /Report: 12 pages/);
      assert.deepEqual(recordsOf(tab), [], `after the page that followed, ${visit}`);
    }
    assert.equal(waitsIn(methods), waits, 'no later page asked for the task');
    assert.equal(server.runs(), 1);
  });

  test(`${revision}: the result survives a tool list that fails three times`, async (t) => {
    const { server, faults, source, methods } = await leftRunning(t, revision);
    faults.left = 3;
    const page = await openNextPage(source(), listFailed, 'the list failed');
    server.finish('Report: 12 pages');
    for (const left of [1, 0]) {
      await page.render().continueTurn();
      assert.equal(faults.left, left);
      assert.ok(failureOf(), 'each failure is shown');
      assert.equal(page.requests.length, 0);
    }
    await page.render().continueTurn();
    assertRecovered(page, server, methods);
  });
}

test('a question asked in place of Try again gives the call its one interrupted result', async (t) => {
  const { server, faults, source } = await leftRunning(t, '2026-07-28');
  faults.left = 1;
  const page = await openNextPage(source(), listFailed, 'the list failed');
  await page.render().chat.send('Never mind. What can you do?');
  const { messages } = page.requests[0];
  assert.deepEqual(messages.map(({ role }) => role), ['system', 'user', 'assistant', 'tool', 'user']);
  assert.match(resultsIn(page.requests[0])[0], /This action was interrupted\. Its outcome is unknown/);
  assert.equal(server.runs(), 1);
});

test('New chat after the tool list failed forgets the task', async (t) => {
  const { tab, faults, source } = await leftRunning(t, '2026-07-28');
  faults.left = 1;
  const page = await openNextPage(source(), listFailed, 'the list failed');
  page.render().chat.reset();
  assert.deepEqual(recordsOf(tab), []);
  await page.render().chat.send('Hello');
  assert.deepEqual(page.requests[0].messages.map(({ role }) => role), ['system', 'user']);
});

test('a task the server forgot reads as interrupted on Try again, so the call does not wait for ever', async (t) => {
  const { server, faults, source } = await leftRunning(t, '2026-07-28');
  faults.left = 1;
  const page = await openNextPage(source(), listFailed, 'the list failed');
  server.forget();
  await page.render().continueTurn();
  assert.match(resultsIn(page.requests[0])[0], /This action was interrupted\. Its outcome is unknown/);
  assert.equal(server.runs(), 1);
});

test('a call that was no task reads as interrupted on Try again, and does not run again', async (t) => {
  const { tab, server, faults, source } = await leftRunning(t, '2026-07-28');
  recordsOf(tab).forEach((key) => tab.delete(key));
  faults.left = 1;
  const page = await openNextPage(source(), listFailed, 'the list failed');
  await page.render().continueTurn();
  assert.equal(resultsIn(page.requests[0]).length, 1);
  assert.match(resultsIn(page.requests[0])[0], /This action was interrupted\. Its outcome is unknown/);
  assert.equal(server.runs(), 1);
});

test('Stop during Try again cancels the task once and leaves the interrupted result', async (t) => {
  const { tab, server, faults, source, methods, answered } = await leftRunning(t, '2026-07-28');
  faults.left = 1;
  const page = await openNextPage(source(), listFailed, 'the list failed');
  const chat = await tryAgainWaiting(page, { methods, answered });
  chat.stop();
  await until(() => server.cancels().length > 0, 'the task was cancelled');
  assert.equal(server.cancels().length, 1);
  assert.ok([...tab.values()].some((value) => value.includes(INTERRUPTED_RESULT)));
});

test('a source with no resume keeps the interrupted result when its tool list fails', async (t) => {
  const { faults, source, server } = await leftRunning(t, '2026-07-28');
  faults.left = 1;
  const real = source();
  const plain: ToolSource = {
    listTools: (options) => real.listTools(options), callTool: (...call) => real.callTool(...call),
  };
  const page = await openNextPage(plain, () => true, 'the page loaded');
  await page.render().chat.send('Is it ready?');
  assert.ok(failureOf());
  await page.render().chat.send('Is it ready now?');
  assert.deepEqual(resultsIn(page.requests[0]).length, 1);
  assert.match(resultsIn(page.requests[0])[0], /This action was interrupted\. Its outcome is unknown/);
  assert.equal(server.runs(), 1);
});
