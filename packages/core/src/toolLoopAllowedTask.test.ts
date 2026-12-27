// A call the Auto classifier blocked and the visitor allowed anyway, when it runs as a task that outlives its page
// (toolLoopCalls.ts, toolLoop.ts): the conversation holds it as `<id>_allowed`, so the source runs it under that id
// and records its task under it, and a page that loads while the task runs finds the call waiting under that id, gets
// its result from the source with no card and no classifier, and runs no tool. A waiting call that only carries the
// suffix, with arguments the blocked call did not have, passes the gate as any waiting call does.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ConversationApproval } from './approval/approvalGate.ts';
import { createApprovalMemory } from './approval/approvalMemory.ts';
import { runConversation } from './toolLoop.ts';
import type { ChatMessage, ChatRequest, ProviderSession, ToolCall, ToolCallOptions, ToolSource } from './types.ts';

const ORDER = { name: 'place_order', description: 'Places an order', inputSchema: { type: 'object' } };
const CALL: ToolCall = { id: 'c1', name: 'place_order', arguments: { sku: 'A1' } };
const BLOCKED = 'Tool error: a safety check blocked this action, so it did not run.';
const BLOCK = '{"allow":false,"reason":"The visitor did not ask for an order."}';

// A session whose model answers 'Done.' and whose classifier blocks every call, keeping what each received.
function blockingSession() {
  const requests: ChatRequest[] = [];
  const classified: ChatRequest[] = [];
  const session: ProviderSession = {
    providerId: 'p', model: 'm',
    chat: async (request) => {
      if (request.options?.responseFormat) {
        classified.push(request);
        return { message: { role: 'assistant', content: BLOCK }, finishReason: 'stop', model: 'm' };
      }
      requests.push(request);
      return { message: { role: 'assistant', content: 'Done.' }, finishReason: 'stop', model: 'm' };
    },
  };
  return { session, requests, classified };
}

// A source that runs each call as a task kept under its call id, as McpToolSource does, and gives the task's result
// to a later page through `resume`.
function taskShop() {
  const tasks = new Map<string, string>();
  const calls: ToolCallOptions[] = [];
  const tools: ToolSource = {
    listTools: async () => [ORDER],
    callTool: async (_name, _args, options = {}) => {
      calls.push(options);
      tasks.set(options.callId ?? '', 'Order 7 placed');
      return 'Order 7 placed';
    },
    resume: (_name, callId) => {
      const result = tasks.get(callId);
      return result === undefined ? null : Promise.resolve(result);
    },
  };
  return { tools, calls, tasks };
}

function auto(): { approval: ConversationApproval; shown: unknown[] } {
  const shown: unknown[] = [];
  const approval: ConversationApproval = { policy: { mode: 'auto' }, memory: createApprovalMemory(),
    ask: async (request) => {
      shown.push(request);
      return 'approve';
    } };
  return { approval, shown };
}

// The conversation the chat keeps once the classifier blocked the call and the visitor allowed it anyway.
const blocked: ChatMessage[] = [
  { role: 'user', content: 'Order A1' },
  { role: 'assistant', content: '', toolCalls: [CALL] },
  { role: 'tool', toolCallId: 'c1', name: 'place_order', content: BLOCKED },
];

const toolResults = (request: ChatRequest) => request.messages.filter(({ role }) => role === 'tool')
  .map(({ content }) => String(content));

test('a call allowed anyway runs under the id the conversation holds it by', async () => {
  const { tools, calls, tasks } = taskShop();
  const { session } = blockingSession();
  await runConversation({ session, tools, messages: blocked, approval: auto().approval, allowedCall: CALL });
  assert.deepEqual(calls.map(({ callId }) => callId), ['c1_allowed']);
  assert.deepEqual([...tasks.keys()], ['c1_allowed']);
});

test('a page that loads while a call allowed anyway runs reads its result, with no card and no classifier',
  async () => {
    const { tools, calls, tasks } = taskShop();
    tasks.set('c1_allowed', 'Order 7 placed');
    const { session, requests, classified } = blockingSession();
    const { approval, shown } = auto();
    const waiting: ToolCall = { ...CALL, id: 'c1_allowed' };
    const left: ChatMessage[] = [...blocked, { role: 'assistant', content: '', toolCalls: [waiting] }];
    const added = await runConversation({ session, tools, messages: left, approval });
    assert.deepEqual(calls, [], 'the tool does not run again');
    assert.equal(shown.length, 0);
    assert.equal(classified.length, 0);
    assert.deepEqual(added[0],
      { role: 'tool', toolCallId: 'c1_allowed', name: 'place_order', content: 'Order 7 placed' });
    assert.equal(toolResults(requests[0]).at(-1), 'Order 7 placed');
  });

test('a waiting call with the suffix and arguments the blocked call did not have passes the gate', async () => {
  const { tools, calls, tasks } = taskShop();
  tasks.set('c1_allowed', 'Order 7 placed');
  const { session, requests, classified } = blockingSession();
  const other: ToolCall = { id: 'c1_allowed', name: 'place_order', arguments: { sku: 'B2' } };
  const left: ChatMessage[] = [...blocked, { role: 'assistant', content: '', toolCalls: [other] }];
  await runConversation({ session, tools, messages: left, approval: auto().approval });
  assert.deepEqual(calls, []);
  assert.equal(classified.length, 1, 'the classifier reads the call');
  assert.match(toolResults(requests[0]).at(-1) ?? '', /safety check blocked/);
});
