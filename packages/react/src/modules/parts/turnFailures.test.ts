// A module's turn whose answer failed once its tools ran keeps the failure's words after the next question (#1122). On
// main at b6d9464, the chat showed the failure once, under the last turn, and the next question took it away, so the
// turn showed its tool done and nothing else. The hook runs on the stand-ins of React (chatHook.testing.ts), which run
// the cleanups of every effect at each render, so the test renders the module again only once an answer ended.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WalletRequestError } from '@tensorpass/aiconnect';
import type { ChatRequest, ChatResponse, ProviderSession, ToolSource } from '@tensorpass/aiconnect';
import { answer, cells, connect, runCleanups, useModuleChat } from '../../chatHook.testing.ts';

const SYSTEM = 'You sell books.';
const ORDERING: ChatResponse = { message: { role: 'assistant', content: '', toolCalls: [
  { id: 'o1', name: 'place_order', arguments: { title: 'Piranesi' } }] }, finishReason: 'toolCalls', model: 'm' };

// A shop whose first question places an order, after which the provider fails, and whose next question is answered.
// `asked` counts the requests it was sent.
let asked = 0;
const shop: ProviderSession = {
  providerId: 'aiwallet',
  model: 'm',
  chat: async (request: ChatRequest) => {
    asked += 1;
    const last = request.messages.at(-1)!;
    if (last.content === 'Order Piranesi') {
      return ORDERING;
    }
    if (last.role === 'tool') {
      throw new WalletRequestError('The gateway failed.', 500, undefined, 'provider_down');
    }
    return answer(request, 'Order 1 is on its way.');
  },
};
const tools: ToolSource = {
  listTools: async () => [{ name: 'place_order', description: 'Order a book', inputSchema: { type: 'object' } }],
  callTool: async () => '{"order":1}',
};

// The tab's sessionStorage, and a window whose listeners the test does not fire.
function openTab(t: { after: (cleanup: () => void) => void }): void {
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
}

// Starts a render of the hook from its first cell, as React does once its state changed.
function nextRender(): void {
  runCleanups();
  cells.cursor = 0;
  cells.effects = [];
}

// Renders the module's hook and runs the effects of that render, as React does.
function useRenderedModule() {
  nextRender();
  const chat = useModuleChat({ system: SYSTEM, tools, variant: 'panel' });
  for (const effect of cells.effects) {
    const cleanup = effect();
    if (typeof cleanup === 'function') {
      cells.cleanups.push(cleanup as () => void);
    }
  }
  return chat;
}

// Waits until the shop was sent `count` requests, then lets the run that sent them end.
async function answered(count: number): Promise<void> {
  while (asked < count) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  await new Promise((resolve) => setTimeout(resolve, 20));
}

test('a turn whose answer failed once its tools ran keeps the failure\'s words after the next question', async (t) => {
  openTab(t);
  connect(shop);
  useRenderedModule().ask('Order Piranesi');
  await answered(2);
  useRenderedModule();
  const failed = useRenderedModule();
  const words = failed.error;
  assert.equal(typeof words, 'string');
  assert.deepEqual(failed.turns.map((turn) => [Boolean(turn.failed), turn.tools.length]), [[false, 1]]);
  // The chat shows the failure under the last turn, so the turn shows no line of its own yet.
  assert.equal(failed.failureOf(0), null);

  failed.ask('Did it go through?');
  await answered(3);
  const next = useRenderedModule();
  assert.deepEqual(next.turns.map(({ answer: text }) => text), ['', 'Order 1 is on its way.']);
  assert.equal(next.error, null);
  assert.equal(next.failureOf(0), words, 'the first turn keeps the words of its failure');
  assert.equal(next.failureOf(1), null);
});
