// The tool activity of a turn whose answers reuse a call id, as those of a provider that omits ids do, since each
// answer's calls are then numbered from `call_0`. Read from `useAiChat` on the stand-ins of React
// (chatHook.testing.ts): each call keeps its own arguments, result and card, on the page and on the next one.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatRequest, ChatResponse, ProviderSession, ToolCall, ToolSource } from '@tensorpass/aiconnect';
import type { ApprovalSetting } from '@tensorpass/aiconnect/approval';
import { conversationKey } from './savedConversation.ts';
import type { ChatTurn } from './useAiChat.ts';
import { answer, cells, connect, runCleanups, useAiChat } from './chatHook.testing.ts';

const SYSTEM = 'You sell books.';
const KEY = conversationKey({ variant: 'hook', system: SYSTEM });
const BOOKS: Record<string, string> = { dreamy: 'Piranesi', cosy: 'The Hobbit' };
const search = (mood: string): ToolCall => ({ id: 'call_0', name: 'search_books', arguments: { mood } });

// A session that searches for one mood per answer, each search under the same id, then answers with text. The Auto
// classifier reads its `verdicts`.
function searchSession(moods: string[], verdicts: string[] = []): ProviderSession {
  const left = [...moods];
  return { providerId: 'aiwallet', model: 'm', chat: async (request: ChatRequest): Promise<ChatResponse> => {
    if (request.options?.responseFormat) {
      return answer({ ...request, onText: undefined }, verdicts.shift() ?? '');
    }
    const mood = left.shift();
    if (mood === undefined) {
      return answer(request, 'Here they are.');
    }
    const message = { role: 'assistant' as const, content: '', toolCalls: [search(mood)] };
    return { message, finishReason: 'toolCalls', model: 'm' };
  } };
}

const catalog: ToolSource = {
  listTools: async () => [{ name: 'search_books', description: 'Find books', inputSchema: {} }],
  callTool: async (_name, args) => BOOKS[String(args.mood)],
};

const lastTurn = () => (cells.values[5] as ChatTurn[]).at(-1)!;
const shown = (turn: ChatTurn) => turn.tools.map(({ call, result }) => [call.arguments.mood, result]);

function useSearchChat(session: ProviderSession, tools = catalog, approval?: ApprovalSetting) {
  connect(session);
  return useAiChat({ system: SYSTEM, tools, approval });
}

// Resolves once `ready` holds, or after 500 tries.
async function until(ready: () => unknown) {
  for (let tries = 0; tries < 500 && !ready(); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

test('two answers that reuse a call id each keep their own call and result', async () => {
  await useSearchChat(searchSession(['dreamy', 'cosy'])).send('Find one dreamy book, then one cosy book');
  assert.deepEqual(shown(lastTurn()), [['dreamy', 'Piranesi'], ['cosy', 'The Hobbit']]);
});

test('a card for a call that reuses the id of a declined one leaves the declined call as it was', async () => {
  const chat = useSearchChat(searchSession(['dreamy', 'cosy']), catalog, 'ask');
  const sent = chat.send('Find one dreamy book, then one cosy book');
  await until(() => lastTurn().tools[0]?.decide);
  const { decide } = lastTurn().tools[0];
  decide?.('decline');
  const nextDecide = () => lastTurn().tools.find((activity) => activity.decide && activity.decide !== decide)?.decide;
  await until(nextDecide);
  nextDecide()?.('approve');
  await sent;
  assert.deepEqual(shown(lastTurn()), [['dreamy', null], ['cosy', 'The Hobbit']]);
  assert.deepEqual(lastTurn().tools.map(({ approval }) => approval?.status), ['declined', 'approved']);
});

test('Allow anyway writes into the blocked call, not into the later one that reuses its id', async () => {
  const verdicts = ['{"allow":false,"reason":"Not asked for."}', '{"allow":true,"reason":""}'];
  const chat = useSearchChat(searchSession(['dreamy', 'cosy'], verdicts), catalog, 'auto');
  await chat.send('Find one dreamy book, then one cosy book');
  assert.deepEqual(shown(lastTurn()), [['dreamy', null], ['cosy', 'The Hobbit']]);
  lastTurn().tools[0].allowAnyway?.();
  await until(() => lastTurn().tools[0].result);
  assert.deepEqual(shown(lastTurn()), [['dreamy', 'Piranesi'], ['cosy', 'The Hobbit']]);
});

// Starts a render of the hook from its first cell, as React does once its state changed.
function nextRender(): void {
  runCleanups();
  cells.cursor = 0;
  cells.effects = [];
}

// Renders the hook again and runs the effects of that render.
function useRenderedChat(tools: ToolSource) {
  nextRender();
  const chat = useAiChat({ system: SYSTEM, tools });
  for (const effect of cells.effects) {
    const cleanup = effect();
    if (typeof cleanup === 'function') {
      cells.cleanups.push(cleanup as () => void);
    }
  }
  return chat;
}

test('a page that loads while the second call runs shows both, and gives the second its result', async (t) => {
  const kept = new Map<string, string>();
  const sessionStorage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
  Object.assign(globalThis, { window: { sessionStorage, addEventListener() {}, removeEventListener() {} } });
  t.after(() => {
    runCleanups();
    Reflect.deleteProperty(globalThis, 'window');
  });
  let cosyRuns = false;
  connect(searchSession(['dreamy', 'cosy']));
  const before = useRenderedChat({ ...catalog, callTool: (name, args) => {
    cosyRuns = args.mood === 'cosy';
    return cosyRuns ? new Promise(() => {}) : catalog.callTool(name, args);
  } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  void before.send('Find one dreamy book, then one cosy book');
  await until(() => cosyRuns);
  const left = kept.get(KEY)!;

  const after: ToolSource = { ...catalog, resume: async () => 'The Hobbit' };
  connect(searchSession([]));
  kept.set(KEY, left);
  useRenderedChat(after);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(shown(lastTurn()), [['dreamy', 'Piranesi'], ['cosy', null]]);
  useRenderedChat(after);
  await until(() => lastTurn().answer);
  assert.deepEqual(shown(lastTurn()), [['dreamy', 'Piranesi'], ['cosy', 'The Hobbit']]);
});
