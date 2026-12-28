// A call runs, and reaches the approval gate, only with an object as its arguments (toolLoop.ts), from the audit of
// 15 December 2026: a rule's `when` reads the fields of an object, so arguments sent as a JSON text, an array or a
// number slipped past a deny rule. A JSON text that holds an object is read once where the loop reads the answer, so
// the gate, the hooks, the tool and the kept conversation read that object. Any other value reads a tool error, shows
// no card and runs no tool.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ConversationApproval } from './approval/approvalGate.ts';
import { DENIED } from './approval/approvalGate.ts';
import { createApprovalMemory } from './approval/approvalMemory.ts';
import type { ApprovalMode, ApprovalRequest } from './approval/approvalPolicy.ts';
import { runConversation } from './toolLoop.ts';
import type { ChatMessage, ProviderSession, ToolCall, ToolSource } from './types.ts';

const NOT_AN_OBJECT = 'Tool error: the arguments of this call are not a JSON object, so it did not run';

function played(replies: ChatMessage[]): ProviderSession {
  return {
    providerId: 'test', model: 'test',
    chat: async () => {
      const message = (replies.shift() ?? { role: 'assistant', content: 'Done.' }) as ChatMessage & {
        role: 'assistant' };
      return { message, finishReason: message.toolCalls?.length ? 'toolCalls' : 'stop', model: 'm' };
    },
  };
}

function shop() {
  const ran: unknown[] = [];
  const tools: ToolSource = {
    listTools: async () => [{ name: 'refund_order', description: 'Refund an order', inputSchema: {} }],
    callTool: async (_name, args) => {
      ran.push(args);
      return 'refunded';
    },
  };
  return { tools, ran };
}

// The site's policy: refunds over 100 are denied, read from the call's `amount` field.
function denyingLargeRefunds(mode: ApprovalMode) {
  const cards: ApprovalRequest[] = [];
  const read: unknown[] = [];
  const approval: ConversationApproval = {
    policy: { mode, rules: [{ tool: 'refund_order', effect: 'deny', when: (args) => {
      read.push(args);
      return (args.amount as number) > 100;
    } }] },
    memory: createApprovalMemory(),
    ask: async (request) => {
      cards.push(request);
      return 'approve';
    },
  };
  return { approval, cards, read };
}

const callWith = (args: unknown): ToolCall => (
  { id: 'c1', name: 'refund_order', arguments: args as ToolCall['arguments'] });
const calling = (call: ToolCall): ChatMessage => ({ role: 'assistant', content: '', toolCalls: [call] });
const QUESTION: ChatMessage[] = [{ role: 'system', content: 'You run a shop.' }, { role: 'user', content: 'Refund' }];
const resultsOf = (added: ChatMessage[]) => added.flatMap((message) => (
  message.role === 'tool' ? [message.content] : []));

const CASES: { name: string; args: unknown; result: string }[] = [
  { name: 'a JSON string of an object', args: '{"amount":500}', result: DENIED },
  { name: 'a JSON string of an array', args: '[{"amount":500}]', result: NOT_AN_OBJECT },
  { name: 'an invalid JSON string', args: '{"amount":500', result: NOT_AN_OBJECT },
  { name: 'null', args: null, result: NOT_AN_OBJECT },
  { name: 'an array', args: [{ amount: 500 }], result: NOT_AN_OBJECT },
  { name: 'a number', args: 500, result: NOT_AN_OBJECT },
  { name: 'a boolean', args: true, result: NOT_AN_OBJECT },
  { name: 'undefined', args: undefined, result: NOT_AN_OBJECT },
];

for (const mode of ['trust', 'ask', 'auto'] satisfies ApprovalMode[]) {
  for (const { name, args, result } of CASES) {
    test(`a call whose arguments are ${name} runs nothing against a deny rule in ${mode}`, async () => {
      const { tools, ran } = shop();
      const gate = denyingLargeRefunds(mode);
      const shown: ToolCall[] = [];
      const added = await runConversation({
        session: played([calling(callWith(args))]), tools, messages: QUESTION, approval: gate.approval,
        onToolCall: (call) => shown.push(call),
      });
      assert.deepEqual(ran, []);
      assert.deepEqual(shown, []);
      assert.deepEqual(gate.cards, []);
      assert.deepEqual(resultsOf(added), [result]);
      // Only the object a JSON text holds reaches the predicate.
      assert.deepEqual(gate.read, result === DENIED ? [{ amount: 500 }] : []);
    });
  }
}

test('a JSON string of an object is read once, and the hooks, the tool and the answer read the object', async () => {
  const { tools, ran } = shop();
  const gate = denyingLargeRefunds('trust');
  const shown: ToolCall[] = [];
  const added = await runConversation({
    session: played([calling(callWith('{"amount":50}'))]), tools, messages: QUESTION, approval: gate.approval,
    onToolCall: (call) => shown.push(call),
  });
  assert.deepEqual(gate.read, [{ amount: 50 }]);
  assert.deepEqual(shown.map((call) => call.arguments), [{ amount: 50 }]);
  assert.deepEqual(ran, [{ amount: 50 }]);
  const answer = added[0] as ChatMessage & { role: 'assistant' };
  assert.deepEqual(answer.toolCalls?.[0].arguments, { amount: 50 });
  assert.deepEqual(resultsOf(added), ['refunded']);
});

test('with no approval, a call whose arguments are not an object runs nothing', async () => {
  for (const { args, result } of CASES) {
    const { tools, ran } = shop();
    const added = await runConversation({ session: played([calling(callWith(args))]), tools, messages: QUESTION });
    assert.deepEqual(resultsOf(added), [result === DENIED ? 'refunded' : NOT_AN_OBJECT], String(args));
    assert.deepEqual(ran, result === DENIED ? [{ amount: 500 }] : [], String(args));
  }
});

test('an allowed call whose arguments are not an object runs nothing', async () => {
  for (const args of ['{"amount":500}', null, [1], 7]) {
    const { tools, ran } = shop();
    const added = await runConversation({
      session: played([]), tools, messages: QUESTION, allowedCall: callWith(args),
    });
    assert.deepEqual(ran, [], String(args));
    assert.deepEqual(resultsOf(added), [NOT_AN_OBJECT], String(args));
  }
});

test('a leading value# tag is stripped from text and array tool arguments before hooks, gate and callTool',
  async () => {
    const ran: { name: string; args: Record<string, unknown> }[] = [];
    const shown: ToolCall[] = [];
    const tools: ToolSource = {
      listTools: async () => [
        {
          name: 'suggest_meal',
          description: 'Suggest a meal',
          inputSchema: { type: 'object', properties: { dishes: { type: 'string' } } },
        },
        {
          name: 'suggest_meal_list',
          description: 'Suggest a meal from a list',
          inputSchema: { type: 'object', properties: { dishes: { type: 'array', items: { type: 'string' } } } },
        },
      ],
      callTool: async (name, args) => {
        ran.push({ name, args });
        return 'ok';
      },
    };
    const calls: ToolCall[] = [
      { id: 'c1', name: 'suggest_meal', arguments: { dishes: '<value#d5b6c149>\nm1=2 a1=2 b1=4 d1=1' } },
      { id: 'c2', name: 'suggest_meal_list', arguments: { dishes: '<value#d5b6c149>\n["m1","a1"]' } },
    ];
    const added = await runConversation({
      session: played([{ role: 'assistant', content: '', toolCalls: calls }]),
      tools,
      messages: QUESTION,
      onToolCall: (call) => shown.push(call),
    });
    assert.deepEqual(ran, [
      { name: 'suggest_meal', args: { dishes: 'm1=2 a1=2 b1=4 d1=1' } },
      { name: 'suggest_meal_list', args: { dishes: ['m1', 'a1'] } },
    ]);
    assert.deepEqual(shown.map((call) => call.arguments), [
      { dishes: 'm1=2 a1=2 b1=4 d1=1' },
      { dishes: ['m1', 'a1'] },
    ]);
    const answer = added[0] as ChatMessage & { role: 'assistant' };
    assert.deepEqual(answer.toolCalls?.map((call) => call.arguments), [
      { dishes: 'm1=2 a1=2 b1=4 d1=1' },
      { dishes: ['m1', 'a1'] },
    ]);
  });
