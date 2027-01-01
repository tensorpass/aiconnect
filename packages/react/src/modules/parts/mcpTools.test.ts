// The tool source of a module given `mcp` (mcpTools.ts), with a stand in for the MCP client that counts its loads: a
// call the tab holds a task for loads the client and gets the task's result, any other call gets null at once and loads
// nothing, and a source already loaded answers by itself. A call that reads as interrupted is recorded with no outcome.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runConversation } from '@tensorpass/aiconnect';
import type { ChatMessage, ProviderSession, ToolResumeOptions } from '@tensorpass/aiconnect';
import { mcpTools } from './mcpTools.ts';

const SERVER = 'https://shop.example/api/mcp';
const CHAT = { conversationId: 'chat-1' };
const TASK_KEY = `aiconnect:task:chat-1:${SERVER}:c1`;
const INTERRUPTED = 'Tool error: This action was interrupted. Its outcome is unknown; check before doing it again.';

type Context = { after: (cleanup: () => void) => void };
type Load = NonNullable<Parameters<typeof mcpTools>[1]>;

// A page at `href` whose tab holds `entries`, until the test ends.
function openPage(t: Context, { href, entries = {} }: { href?: string; entries?: Record<string, string> } = {}) {
  const values = new Map(Object.entries(entries));
  Object.assign(globalThis, { window: { sessionStorage: { getItem: (key: string) => values.get(key) ?? null } } });
  if (href) {
    Object.assign(globalThis, { location: { href } });
  }
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'location');
  });
  return values;
}

// A client whose source resumes a call with `resumed`. `loads` counts its loads and `sources` the sources made of it,
// `asked` holds the options of each resume, and `load` waits for `ready`.
function client(resumed: () => Promise<string> | null = async () => 'Report: 12 pages', ready?: Promise<void>) {
  const seen = { loads: 0, sources: 0, asked: [] as ToolResumeOptions[] };
  class McpToolSource {
    constructor() {
      seen.sources += 1;
    }

    listTools = async () => [];
    callTool = async () => 'called';
    resume = (_name: string, _callId: string, options: ToolResumeOptions) => {
      seen.asked.push(options);
      return resumed();
    };
  }
  const load = async () => {
    seen.loads += 1;
    await ready;
    return { McpToolSource };
  };
  return { seen, load: load as unknown as Load };
}

test('a call the tab holds a task for loads the client and gets the result of the task', async (t) => {
  openPage(t, { entries: { [TASK_KEY]: 'task-1' } });
  const { seen, load } = client();
  const tools = mcpTools(SERVER, load);
  assert.equal(seen.loads, 0, 'making the source loads nothing');
  assert.equal(await tools.resume!('report', 'c1', CHAT), 'Report: 12 pages');
  assert.equal(seen.loads, 1);
});

test('a call the tab holds no task for gets null at once and loads nothing', (t) => {
  openPage(t, { entries: { [TASK_KEY]: 'task-1' } });
  const { seen, load } = client();
  const { resume } = mcpTools(SERVER, load);
  assert.equal(resume!('report', 'c2', CHAT), null, 'another call');
  assert.equal(resume!('report', 'c1', { conversationId: 'chat-2' }), null, 'another conversation');
  assert.equal(resume!('report', 'c1'), null, 'a call of no conversation');
  assert.equal(mcpTools('https://other.example/mcp', load).resume!('report', 'c1', CHAT), null, 'another server');
  assert.equal(seen.loads, 0);
});

test('a relative address finds the task recorded under the address it stands for on the page', async (t) => {
  openPage(t, { href: 'https://shop.example/books/7', entries: { [TASK_KEY]: 'task-1' } });
  assert.equal(await mcpTools('/api/mcp', client().load).resume!('report', 'c1', CHAT), 'Report: 12 pages');
});

test('an address the page cannot resolve gets null in place of an error', (t) => {
  openPage(t, { href: 'about:srcdoc', entries: { [TASK_KEY]: 'task-1' } });
  const { seen, load } = client();
  assert.equal(mcpTools('/api/mcp', load).resume!('report', 'c1', CHAT), null);
  assert.equal(mcpTools('http://', load).resume!('report', 'c1', CHAT), null);
  assert.equal(seen.loads, 0);
});

test('a source already loaded is asked itself, since it may hold a task the tab does not', async (t) => {
  openPage(t);
  const { seen, load } = client();
  const tools = mcpTools(SERVER, load);
  await tools.listTools();
  const options = { ...CHAT, images: true, signal: new AbortController().signal };
  assert.equal(await tools.resume!('report', 'c1', options), 'Report: 12 pages');
  assert.deepEqual(seen.asked, [options], 'the source gets the conversation and the signal');
  assert.equal(seen.loads, 1);
});

test('calls made while the client loads share one source', async (t) => {
  openPage(t, { entries: { [TASK_KEY]: 'task-1' } });
  const { promise: ready, resolve: arrive } = Promise.withResolvers<void>();
  const { seen, load } = client(undefined, ready);
  const tools = mcpTools(SERVER, load);
  const both = Promise.all([tools.resume!('report', 'c1', CHAT), tools.listTools()]);
  arrive();
  await both;
  assert.deepEqual([seen.loads, seen.sources], [1, 1]);
});

test('a call stopped while the client loads still reaches the source, which cancels its task', async (t) => {
  openPage(t, { entries: { [TASK_KEY]: 'task-1' } });
  const { promise: ready, resolve: arrive } = Promise.withResolvers<void>();
  const { seen, load } = client(undefined, ready);
  const stop = new AbortController();
  const resumed = mcpTools(SERVER, load).resume!('report', 'c1', { ...CHAT, signal: stop.signal });
  stop.abort();
  arrive();
  await resumed;
  assert.deepEqual(seen.asked, [{ ...CHAT, signal: stop.signal }]);
  assert.equal(seen.asked[0].signal?.aborted, true);
});

test('a call whose record goes while the client loads reads as interrupted', async (t) => {
  openPage(t, { entries: { [TASK_KEY]: 'task-1' } });
  assert.equal(await mcpTools(SERVER, client(() => null).load).resume!('report', 'c1', CHAT), INTERRUPTED);
});

test('a held call whose client fails to load reads as interrupted, and the next call loads it again', async (t) => {
  openPage(t, { entries: { [TASK_KEY]: 'task-1' } });
  const { load } = client();
  let offline = true;
  const tools = mcpTools(SERVER, async () => {
    if (offline) {
      throw new TypeError('Failed to fetch dynamically imported module');
    }
    return load();
  });
  assert.equal(await tools.resume!('report', 'c1', CHAT), INTERRUPTED, 'its task had started');
  const stopped = { ...CHAT, signal: AbortSignal.abort() };
  await assert.rejects(async () => tools.resume!('report', 'c1', stopped), /Failed to fetch/, 'a stopped call');
  await assert.rejects(tools.listTools(), /Failed to fetch/, 'the catalog');
  offline = false;
  assert.equal(await tools.resume!('report', 'c1', CHAT), 'Report: 12 pages');
});

test('a held call that reads as interrupted is recorded with no outcome, since its tool may have acted', async (t) => {
  openPage(t, { entries: { [TASK_KEY]: 'task-1' } });
  const session: ProviderSession = {
    providerId: 'test', model: 'm',
    chat: async () => ({ message: { role: 'assistant', content: 'Done.' }, finishReason: 'stop', model: 'm' }),
  };
  const messages: ChatMessage[] = [{ role: 'user', content: 'Write the report' },
    { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'report', arguments: {} }] }];
  const offline: Load = async () => {
    throw new TypeError('Failed to fetch dynamically imported module');
  };
  for (const [load, content, outcome] of [
    [client().load, 'Report: 12 pages', 'completed'], [client(() => null).load, INTERRUPTED, undefined],
    [offline, INTERRUPTED, undefined],
  ] as const) {
    const { resume } = mcpTools(SERVER, load);
    const listTools = async () => [{ name: 'report', description: 'Write a report', inputSchema: {} }];
    const tools = { listTools, callTool: async () => 'called', resume };
    const [result] = await runConversation({ session, tools, messages, ...CHAT });
    assert.ok(result.role === 'tool');
    assert.deepEqual([result.content, result.outcome], [content, outcome]);
  }
});
