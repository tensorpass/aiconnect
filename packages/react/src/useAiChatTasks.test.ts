// A call whose tool source can resume it (`ToolSource.resume`), as `McpToolSource` does for a task its server keeps,
// read from `useAiChat` on the stand-ins of React (chatHook.testing.ts): a page that loads while the call runs asks the
// source for its result, continues the turn with the model's answer and runs the tool no second time; a chat that
// leaves the page, as on a route change, leaves the call waiting for the page that shows it next; and a source with no
// `resume`, or a question asked once React hid the chat and showed it again, gives such a call the interrupted result.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  AiConnect, ChatRequest, ChatResponse, ConnectionState, ProviderSession, ToolCall, ToolCallOptions, ToolResumeOptions,
  ToolSource,
} from '@tensorpass/aiconnect';
import { INTERRUPTED_RESULT } from './interruptedCalls.ts';
import { conversationKey } from './savedConversation.ts';
import type { ChatTurn, UseAiChatOptions } from './useAiChat.ts';
import { answer, cells, connect, runCleanups, useAiChat } from './chatHook.testing.ts';

const SYSTEM = 'You build reports.';
const KEY = conversationKey({ variant: 'hook', system: SYSTEM });
const REPORT: ToolCall = { id: 'r1', name: 'report', arguments: { year: 2026 } };

const asking = (calls: ToolCall[]): ChatResponse => (
  { message: { role: 'assistant', content: 'Building.', toolCalls: calls }, finishReason: 'toolCalls', model: 'm' });

// A page's tab, whose sessionStorage the test reads and writes in the map it returns.
function openTab(t: { after: (cleanup: () => void) => void }): Map<string, string> {
  const values = new Map<string, string>();
  const sessionStorage = {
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

// Renders the hook on a chat that stays on the page. With settings written inline, `useAiChat` gets new ones at each
// render, so the effects that read them run again, and no cleanup tells the chat that it left the page.
function useChatAgain(options: UseAiChatOptions) {
  nextRender();
  const chat = useAiChat(options);
  runEffects();
  return chat;
}

// Renders the hook again and runs the effects of that render, after the cleanups of the render before.
function useRenderedChat(options: UseAiChatOptions) {
  runCleanups();
  return useChatAgain(options);
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function session(...answers: ((request: ChatRequest) => ChatResponse)[]) {
  const requests: ChatRequest[] = [];
  const played: ProviderSession = { providerId: 'aiwallet', model: 'm', chat: async (request) => {
    requests.push(request);
    return answers[requests.length - 1](request);
  } };
  return { session: played, requests };
}

// The shop's report tool, which runs until the page goes, and whose source resumes a call with `resumed` when given.
function source(resumed?: (callId: string, options: ToolResumeOptions) => Promise<string> | null) {
  const runs: ToolCallOptions[] = [];
  const tools: ToolSource = {
    listTools: async () => [{ name: 'report', description: 'Build the report', inputSchema: {} }],
    callTool: (_name, _args, options = {}) => {
      runs.push(options);
      return new Promise(() => {});
    },
    ...(resumed && {
      resume: (_name: string, callId: string, options: ToolResumeOptions = {}) => resumed(callId, options),
    }),
  };
  return { tools, runs };
}

interface Kept {
  exchanges: { role: string; toolCallId?: string; content?: unknown }[][];
}

const keptOf = (tab: Map<string, string>) => JSON.parse(tab.get(KEY)!) as Kept;
const toolMessages = (kept: Kept) => kept.exchanges.flat().filter(({ role }) => role === 'tool');


test('a page that loads while a call runs asks its source for the result and runs the tool once', async (t) => {
  const tab = openTab(t);
  const first = session(() => asking([REPORT]));
  const before = source(() => null);
  connect(first.session);
  const page = useRenderedChat({ system: SYSTEM, tools: before.tools });
  await settle();
  void page.send('Build the yearly report');
  await settle();
  const left = tab.get(KEY)!;
  assert.deepEqual(toolMessages(keptOf(tab)), [], 'the call waits for its result');
  assert.equal(before.runs[0].callId, 'r1');
  const { conversationId } = JSON.parse(left) as { conversationId?: string };
  assert.match(conversationId ?? '', /^[\da-f]{24}$/, 'the tab keeps the conversation with its id');
  assert.equal(before.runs[0].conversationId, conversationId, 'the call names the conversation the tab keeps');

  const second = session((request) => answer(request, 'Here is the yearly report.'));
  const asked: [string, string | undefined][] = [];
  const after = source((callId, options) => {
    asked.push([callId, options.conversationId]);
    return Promise.resolve('Report: 12 pages');
  });
  connect(second.session);
  tab.set(KEY, left);
  useRenderedChat({ system: SYSTEM, tools: after.tools });
  await settle();
  useRenderedChat({ system: SYSTEM, tools: after.tools });
  await settle();
  await settle();
  assert.deepEqual(asked, [['r1', conversationId]], 'the next page asks for the call of the same conversation');
  assert.deepEqual(after.runs, [], 'the tool does not run again');
  const read = second.requests[0].messages.filter(({ role }) => role === 'tool').map(({ content }) => String(content));
  assert.equal(read.length, 1);
  assert.match(read[0], /Report: 12 pages/);
  const turns = cells.values[5] as ChatTurn[];
  assert.equal(turns.at(-1)?.answer.endsWith('Here is the yearly report.'), true);
  assert.equal(turns.at(-1)?.tools[0].result, 'Report: 12 pages');
});

test('a chat that leaves the page leaves the call waiting, stopped for another reason than Stop', async (t) => {
  const tab = openTab(t);
  const first = session(() => asking([REPORT]));
  const before = source(() => null);
  connect(first.session);
  const page = useRenderedChat({ system: SYSTEM, tools: before.tools });
  await settle();
  void page.send('Build the yearly report');
  await settle();
  connect(session(() => answer({} as ChatRequest, 'unused')).session);
  await settle();
  const reason: unknown = before.runs[0].signal?.reason;
  assert.equal(before.runs[0].signal?.aborted, true);
  assert.equal(reason instanceof DOMException && reason.name === 'AbortError', false, 'leaving is not a Stop');
  assert.deepEqual(toolMessages(keptOf(tab)), [], 'no interrupted result is kept for the call');
});

// What an earlier page kept as it left while the report ran, answered by the wallet unless `fields` say otherwise.
const leftRunning = (fields: object = {}) => JSON.stringify({
  format: 2, account: null, open: false,
  turns: [{ question: 'Build the yearly report', answer: 'Building.', tools: [], stopped: true }],
  exchanges: [[
    { role: 'user', content: 'Build the yearly report' },
    { role: 'assistant', content: 'Building.', toolCalls: [REPORT] },
  ]],
  ...fields,
});

test('a page whose source has no resume gives a call left running the interrupted result', async (t) => {
  const tab = openTab(t);
  tab.set(KEY, leftRunning());
  const later = session((request) => answer(request, 'I cannot tell yet.'));
  connect(later.session);
  const plain = source();
  const chat = useRenderedChat({ system: SYSTEM, tools: plain.tools });
  await settle();
  useRenderedChat({ system: SYSTEM, tools: plain.tools });
  await settle();
  await chat.send('Is it ready?');
  const read = later.requests[0].messages.filter(({ role }) => role === 'tool').map(({ content }) => String(content));
  assert.equal(read.length, 1);
  assert.match(read[0], /interrupted/);
  assert.deepEqual(plain.runs, []);
});

test('a page loaded once the free answers ended gives their waiting call the interrupted result',
  async (t) => {
    const tab = openTab(t);
    tab.set(KEY, leftRunning({ account: 'tensorpass', free: true }));
    const later = session((request) => answer(request, 'Here is the yearly report.'));
    connect(later.session, { account: 'tensorpass', signInId: 'first' });
    const { client } = cells.context as { client: AiConnect & { state: ConnectionState } };
    const connected = client.state;
    client.state = { status: 'noWallet', free: { left: 0, ended: 'free_used' } };
    Object.assign(client, { settledState: async () => client.state });
    const after = source(() => Promise.resolve('Report: 12 pages'));
    useRenderedChat({ system: SYSTEM, tools: after.tools });
    await settle();
    assert.equal(useRenderedChat({ system: SYSTEM, tools: after.tools }).turns.length, 1);
    client.state = connected;
    await useRenderedChat({ system: SYSTEM, tools: after.tools }).send('Is it ready?');
    const read = later.requests[0].messages.filter(({ role }) => role === 'tool').map(({ content }) => String(content));
    assert.equal(read.length, 1);
    assert.ok(read[0].includes(INTERRUPTED_RESULT));
  });

test('a page the free answers answer asks the source for the result of their conversation\'s waiting call',
  async (t) => {
    const tab = openTab(t);
    tab.set(KEY, leftRunning({ account: 'tensorpass', free: true }));
    const later = session((request) => answer(request, 'Here is the yearly report.'));
    connect(later.session);
    const { client } = cells.context as { client: AiConnect & { state: ConnectionState } };
    client.state = { status: 'noWallet', free: { session: later.session, left: 2 } };
    Object.assign(client, { settledState: async () => client.state });
    const asked: string[] = [];
    const after = source((callId) => {
      asked.push(callId);
      return Promise.resolve('Report: 12 pages');
    });
    useRenderedChat({ system: SYSTEM, tools: after.tools });
    await settle();
    useRenderedChat({ system: SYSTEM, tools: after.tools });
    await settle();
    await settle();
    assert.deepEqual(asked, ['r1']);
    const read = later.requests[0].messages.filter(({ role }) => role === 'tool').map(({ content }) => String(content));
    assert.equal(read.length, 1, 'the model reads the result, not a call without one');
    assert.match(read[0], /Report: 12 pages/);
  });

test('a chat hidden while a call runs and shown again gives the call a result before the next question', async (t) => {
  openTab(t);
  const asked = session(() => asking([REPORT]), (request) => answer(request, 'I cannot tell yet.'));
  const { tools, runs } = source(() => null);
  connect(asked.session);
  const page = useRenderedChat({ system: SYSTEM, tools });
  await settle();
  void page.send('Build the yearly report');
  await settle();
  // React runs the cleanups as it hides the chat and the effects as it shows it, and keeps the state.
  const shown = useRenderedChat({ system: SYSTEM, tools });
  await settle();
  await shown.send('Is it ready?');
  assert.deepEqual(asked.requests[1].messages.map(({ role }) => role), [
    'system', 'user', 'assistant', 'tool', 'user',
  ]);
  assert.match(String(asked.requests[1].messages[3].content), /interrupted/);
  assert.equal(runs.length, 1);
});

const rolesOf = (messages: { role: string }[]) => messages.map(({ role }) => role);
const keptRoles = (tab: Map<string, string>) => keptOf(tab).exchanges.map(rolesOf);

test('a question asked before the page takes its conversation back is answered, and the old call waits no more',
  async (t) => {
    const tab = openTab(t);
    tab.set(KEY, leftRunning());
    const later = session((request) => answer(request, 'From nine to five.'));
    connect(later.session);
    const { client } = cells.context as { client: AiConnect };
    const { promise: settled, resolve: settleState } = Promise.withResolvers<void>();
    Object.assign(client, { settledState: async () => {
      await settled;
      return client.state;
    } });
    const { tools } = source(() => Promise.resolve('Report: 12 pages'));
    const sent = useRenderedChat({ system: SYSTEM, tools }).send('When do you open?');
    settleState();
    await sent;
    assert.deepEqual(rolesOf(later.requests[0].messages), ['system', 'user', 'assistant', 'tool', 'user']);
    // The chat keeps the conversation at the render that follows its answer.
    useRenderedChat({ system: SYSTEM, tools });
    assert.deepEqual(keptRoles(tab), [['user', 'assistant', 'tool'], ['user', 'assistant']]);
  });

// A page the free answers of `free` answer until the function it returns connects the visitor's wallet, `wallet`.
function freeUntilConnected(free: ProviderSession, wallet: ProviderSession): () => void {
  connect(wallet);
  const { client } = cells.context as { client: AiConnect & { state: ConnectionState } };
  const connected = client.state;
  const followers: ((state: ConnectionState) => void)[] = [];
  Object.assign(client, {
    state: { status: 'noWallet', free: { session: free, left: 2 } }, settledState: async () => client.state,
    subscribe: (follower: (state: ConnectionState) => void) => {
      followers.push(follower);
      return () => undefined;
    },
  });
  return () => {
    client.state = connected;
    followers.forEach((follow) => follow(connected));
  };
}

test('a conversation taken back after a free answer keeps each result in the exchange of its call', async (t) => {
  const tab = openTab(t);
  tab.set(KEY, leftRunning());
  const free = session((request) => answer(request, 'From nine to five.'));
  const wallet = session((request) => answer(request, 'Yes, on Sundays too.'));
  const connectWallet = freeUntilConnected(free.session, wallet.session);
  const { tools } = source(() => Promise.resolve('Report: 12 pages'));
  const chat = useRenderedChat({ system: SYSTEM, tools });
  await settle();
  await chat.send('When do you open?');
  connectWallet();
  await chat.send('On Sundays too?');
  assert.deepEqual(rolesOf(wallet.requests[0].messages), [
    'system', 'user', 'assistant', 'tool', 'user', 'assistant', 'user',
  ]);
  useRenderedChat({ system: SYSTEM, tools });
  assert.deepEqual(keptRoles(tab), [['user', 'assistant', 'tool'], ['user', 'assistant'], ['user', 'assistant']]);
});

test('a tool that runs when the page takes its conversation back runs to its end', async (t) => {
  const tab = openTab(t);
  tab.set(KEY, leftRunning());
  const free = session(() => asking([{ ...REPORT, id: 'r2' }]), (request) => answer(request, 'The report is ready.'));
  const connectWallet = freeUntilConnected(free.session, session((request) => answer(request, 'Resumed.')).session);
  const { promise: built, resolve: build } = Promise.withResolvers<string>();
  const { promise: started, resolve: start } = Promise.withResolvers<AbortSignal | undefined>();
  const tools: ToolSource = { ...source(() => null).tools, callTool: async (_name, _args, options) => {
    start(options?.signal);
    return built;
  } };
  const chat = useRenderedChat({ system: SYSTEM, tools });
  await settle();
  const sent = chat.send('Build it again');
  const signal = await started;
  connectWallet();
  // React runs the effects of the render that follows, and unmounts none of the chat's own.
  cells.cursor = 0;
  cells.effects = [];
  useAiChat({ system: SYSTEM, tools });
  cells.effects.find((effect) => String(effect).includes('resumedRef'))!();
  const stopped = signal?.aborted;
  build('Report: 14 pages');
  await sent;
  assert.equal(stopped, false, 'the visitor pressed no Stop');
  assert.match(String(free.requests[1].messages.at(-1)!.content), /Report: 14 pages/);
});

test('a page that took a conversation back lets the call of its own answer run as it renders again', async (t) => {
  const tab = openTab(t);
  tab.set(KEY, JSON.stringify({
    format: 2, account: null, open: false, turns: [{ question: 'Hello', answer: 'Hi.', tools: [] }],
    exchanges: [[{ role: 'user', content: 'Hello' }, { role: 'assistant', content: 'Hi.' }]],
  }));
  const later = session(() => asking([REPORT]), (request) => answer(request, 'Here is the yearly report.'));
  connect(later.session);
  const asked: string[] = [];
  const { tools, runs } = source((callId) => {
    asked.push(callId);
    return null;
  });
  useRenderedChat({ system: SYSTEM, tools });
  await settle();
  const chat = useRenderedChat({ system: SYSTEM, tools });
  await settle();
  void chat.send('Build the yearly report');
  await settle();
  assert.equal(runs.length, 1, 'the report runs');
  useChatAgain({ system: SYSTEM, tools });
  await settle();
  assert.equal(runs[0].signal?.aborted, false, 'the report goes on');
  assert.deepEqual(asked, [], 'the source is not asked for a call that runs on this page');
});
