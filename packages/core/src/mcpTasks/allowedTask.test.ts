// A call the Auto classifier blocked and the visitor allowed anyway, run as a task on a server of each revision, with
// a page that loads while the task runs. The conversation holds the call as `call_0_allowed`, so the task is recorded
// under that id, and the next page gets the task's result. On main at f45c26b, 27 December 2026, the task was recorded
// under `call_0`, the next page found no record for `call_0_allowed`, and the model read that the action was
// interrupted, though the task ran once on the server and finished.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApprovalMemory } from '../approval/approvalMemory.ts';
import { McpToolSource } from '../mcpToolSource.ts';
import { runConversation } from '../toolLoop.ts';
import type { ChatMessage, ProviderSession, ToolCall } from '../types.ts';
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

const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

// A session whose model answers 'Done.' and whose classifier blocks every call.
const blocking: ProviderSession = {
  providerId: 'p', model: 'm',
  chat: async (request) => ({
    message: { role: 'assistant', content: request.options?.responseFormat
      ? '{"allow":false,"reason":"The visitor did not ask for a report."}' : 'Done.' },
    finishReason: 'stop', model: 'm',
  }),
};

const CALL: ToolCall = { id: 'call_0', name: 'report', arguments: {} };
const BLOCKED: ChatMessage[] = [
  { role: 'user', content: 'Run the report' },
  { role: 'assistant', content: '', toolCalls: [CALL] },
  { role: 'tool', toolCallId: 'call_0', name: 'report', content: 'Tool error: a safety check blocked this action' },
];
const approval = () => ({
  policy: { mode: 'auto' as const }, memory: createApprovalMemory(), ask: async () => 'approve' as const,
});

for (const [revision, server] of [['2026-07-28', modernTaskServer], ['2025-11-25', legacyTaskServer]] as const) {
  test(`${revision}: a call allowed anyway whose page loads again while its task runs reads the task's result`,
    async (t) => {
      const tab = openTab(t);
      const played = server();
      const url = await listening(played.http, t);
      const conversationId = 'chat-1';
      const first = new McpToolSource(url);
      await first.listTools();
      const page = new AbortController();
      runConversation({ session: blocking, tools: first, messages: BLOCKED, allowedCall: CALL, conversationId,
        signal: page.signal, approval: approval() }).catch(() => {});
      await played.created;
      await settle();
      assert.ok([...tab.keys()].some((key) => key.endsWith(':call_0_allowed')), 'the task is kept under its id');
      page.abort(new Error('The chat left the page'));
      await settle();

      const waiting: ToolCall = { ...CALL, id: 'call_0_allowed' };
      const left: ChatMessage[] = [...BLOCKED, { role: 'assistant', content: '', toolCalls: [waiting] }];
      const run = runConversation({ session: blocking, tools: new McpToolSource(url), messages: left, conversationId,
        approval: approval() });
      await settle();
      played.finish('Report ready: 42 rows');
      const added = await run;
      assert.match(String(added.find((message) => message.role === 'tool')?.content), /Report ready: 42 rows/);
      assert.equal(played.runs(), 1);
    });
}
