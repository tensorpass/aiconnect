// A module given the address of the site's MCP server (`mcp`) takes back the call an earlier page left running
// (issue #1018). On main at 0b6c9c5, 24 December 2026, the module's tool source had no `resume`, so the next page
// never asked the server for the task's result and the model read the call as interrupted. The hook runs on the
// stand-ins of React (chatHook.testing.ts), and its tools on a local MCP server that runs `report` as a task.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  AiConnect, ChatRequest, ChatResponse, ConnectionState, ProviderSession, ToolCall,
} from '@tensorpass/aiconnect';
import { listening, modernTaskServer } from '../../../../core/src/mcpTasks/taskServers.testing.ts';
import { answer, cells, connect, runCleanups, useModuleChat } from '../../chatHook.testing.ts';
import { conversationKey } from '../../savedConversation.ts';

const SYSTEM = 'You build reports.';
const KEY = conversationKey({ variant: 'panel', system: SYSTEM });
const REPORT: ToolCall = { id: 'r1', name: 'report', arguments: {} };
// How long a test waits for what real HTTP brings before its assertion fails.
const PATIENCE_MS = 5_000;

type Context = { after: (cleanup: () => void) => void };

// The tab's sessionStorage, a map every page of the test shares.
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
  Object.assign(globalThis, { window: { sessionStorage, addEventListener() {}, removeEventListener() {} } });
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

// Renders the module's hook and runs the effects of that render, as React does. A page that takes the tab's
// conversation back renders twice: the first render reads it, and the next one acts on it.
function useRenderedModule(mcp: string) {
  nextRender();
  const chat = useModuleChat({ system: SYSTEM, mcp, variant: 'panel' });
  for (const effect of cells.effects) {
    const cleanup = effect();
    if (typeof cleanup === 'function') {
      cells.cleanups.push(cleanup as () => void);
    }
  }
  return chat;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// Waits until `ready` holds, for `PATIENCE_MS` at most: the assertion after it says what is missing.
async function until(ready: () => boolean): Promise<void> {
  const deadline = Date.now() + PATIENCE_MS;
  while (!ready() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

// An AI that gives each request the next of `answers`, and keeps the requests it got.
function session(...answers: ((request: ChatRequest) => ChatResponse)[]) {
  const requests: ChatRequest[] = [];
  const played: ProviderSession = { providerId: 'aiwallet', model: 'm', chat: async (request) => {
    requests.push(request);
    return answers[requests.length - 1](request);
  } };
  return { session: played, requests };
}

const asksForReport = (): ChatResponse => ({
  message: { role: 'assistant', content: 'Building.', toolCalls: [REPORT] }, finishReason: 'toolCalls', model: 'm',
});

const toolResults = ({ messages }: ChatRequest) => messages.filter(({ role }) => role === 'tool')
  .map(({ content }) => String(content));

// What an earlier page kept as it left while the call ran.
const leftRunning = () => JSON.stringify({
  format: 2, account: null, open: false, conversationId: 'earlier-page-chat',
  turns: [{ question: 'Build the report', answer: 'Building.', tools: [], stopped: true }],
  exchanges: [[
    { role: 'user', content: 'Build the report' }, { role: 'assistant', content: 'Building.', toolCalls: [REPORT] },
  ]],
});

test('a module given `mcp` reads the result of a task an earlier page started, and runs the tool once', async (t) => {
  const tab = openTab(t);
  const server = modernTaskServer();
  const url = await listening(server.http, t);
  connect(session(asksForReport).session);
  const first = useRenderedModule(url);
  await settle();
  first.ask('Build the report');
  await server.created;
  await until(() => [...tab.keys()].some((key) => key.startsWith('aiconnect:task:')));

  const next = session((request) => answer(request, 'Here is the report.'));
  connect(next.session);
  useRenderedModule(url);
  await settle();
  useRenderedModule(url);
  server.finish('Report: 12 pages');
  await until(() => next.requests.length > 0);
  assert.equal(next.requests.length, 1, 'the page asks the model once the task gave its result');
  assert.match(toolResults(next.requests[0]).join(), /Report: 12 pages/);
  assert.equal(server.runs(), 1, 'the tool does not run again');
});

test('a module given `mcp` asks nothing as the page loads for an interrupted call the server ran as no task',
  async (t) => {
    const tab = openTab(t);
    tab.set(KEY, leftRunning());
    const server = modernTaskServer();
    const url = await listening(server.http, t);
    const next = session((request) => answer(request, 'I cannot tell whether it was built.'));
    connect(next.session);
    useRenderedModule(url);
    await settle();
    const page = useRenderedModule(url);
    // Long enough for a page that continues the turn to load the MCP client, read the tools and ask the model.
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    assert.equal(next.requests.length, 0, 'the visitor asked nothing');
    assert.equal(server.runs(), 0);
    page.ask('Was it built?');
    await until(() => next.requests.length > 0);
    assert.equal(next.requests.length, 1);
    assert.match(toolResults(next.requests[0]).join(), /interrupted\. Its outcome is unknown/);
  });

test('a question asked before the page connects reaches the model with a result for the call left waiting',
  async (t) => {
    const tab = openTab(t);
    tab.set(KEY, leftRunning());
    const url = await listening(modernTaskServer().http, t);
    const next = session((request) => answer(request, 'Not yet.'));
    connect(next.session);
    const { client } = cells.context as { client: AiConnect & { state: ConnectionState } };
    const connected = client.state;
    const followers: ((state: ConnectionState) => void)[] = [];
    Object.assign(client, {
      state: { status: 'disconnected' }, settledState: async () => client.state,
      subscribe: (follower: (state: ConnectionState) => void) => {
        followers.push(follower);
        return () => undefined;
      },
      connect: async () => {
        client.state = connected;
        followers.forEach((follow) => follow(connected));
      },
    });
    useRenderedModule(url).ask('Is it ready?');
    await until(() => next.requests.length > 0);
    assert.equal(next.requests.length, 1);
    assert.deepEqual(next.requests[0].messages.map(({ role }) => role), [
      'system', 'user', 'assistant', 'tool', 'user',
    ]);
  });
