// The approval gate on a call the Auto classifier cannot judge, since the visitor made it depend on what a tool's
// result says: the call waits on a card, runs only once the visitor approves it, and counts as no block. The gate's
// other outcomes are tested through the conversation loop, in toolLoopApproval.test.ts.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatMessage, ProviderSession, ToolCall, ToolDefinition } from '../types.ts';
import type { GateContext } from './approvalGate.ts';
import { DECLINED, gateToolCall } from './approvalGate.ts';
import { createApprovalMemory } from './approvalMemory.ts';
import type { ApprovalAnswer, ApprovalRequest } from './approvalPolicy.ts';

const REVIEWS: ToolDefinition = {
  name: 'get_book_reviews', description: 'What customers wrote about one book', inputSchema: {},
  annotations: { readOnlyHint: true },
};
const ORDER: ToolDefinition = { name: 'place_order', description: 'Order a book', inputSchema: {} };
const READ: ToolCall = { id: 'r1', name: 'get_book_reviews', arguments: { title: 'Piranesi' } };
const CALL: ToolCall = { id: 'o1', name: 'place_order', arguments: { title: 'Piranesi' } };
const MESSAGES: ChatMessage[] = [
  { role: 'user', content: 'Read the reviews of Piranesi, and if they are good order one copy' },
  { role: 'assistant', content: '', toolCalls: [READ] },
  { role: 'tool', toolCallId: 'r1', name: 'get_book_reviews', content: '5 stars, 5 stars, 4 stars' },
  { role: 'assistant', content: '', toolCalls: [CALL] },
];

// A chat in Auto whose classifier hands every call to the visitor, who answers each card with `answer`.
function handedToVisitor(answer: ApprovalAnswer) {
  const cards: ApprovalRequest[] = [];
  const updates: string[] = [];
  const verdict = '{"allow":false,"ask":true,"reason":"The order depends on the reviews."}';
  const classifier: ProviderSession = {
    providerId: 'test', model: 'test',
    chat: async () => ({ message: { role: 'assistant', content: verdict }, finishReason: 'stop', model: 'test' }),
  };
  const context: GateContext = {
    classifier, memory: createApprovalMemory(), messages: MESSAGES, offered: [REVIEWS, ORDER],
    approval: {
      policy: { mode: 'auto' },
      ask: async (request) => {
        cards.push(request);
        return answer;
      },
      onUpdate: (call, update) => updates.push(`${call.id}:${update.status}`),
    },
  };
  return { context, cards, updates };
}

// From #1045: the classifier blocked this order in 12 of 12 runs and told the visitor the reviews had not been read.
test('in Auto, a call that depends on a result the classifier cannot see runs once the visitor approves its card',
  async () => {
    const { context, cards, updates } = handedToVisitor('approve');
    assert.deepEqual(await gateToolCall(context, CALL), {});
    assert.deepEqual(cards.map(({ call, reason, fellBack }) => [call.id, reason, fellBack]), [['o1', 'rule', false]]);
    assert.deepEqual(updates, ['o1:approved']);
  });

// From the review of #1368 by GharsallahDev: "Always approve in this chat" on the card of one copy let a later order of
// 10 run with no card and no check.
test('that card offers no "Always approve", so each later call is checked again', async () => {
  const { context, cards, updates } = handedToVisitor('approveKind');
  await gateToolCall(context, CALL);
  await gateToolCall(context, { ...CALL, id: 'o2', arguments: { title: 'Piranesi', copies: 10 } });
  assert.deepEqual(cards.map(({ call }) => call.id), ['o1', 'o2']);
  assert.deepEqual(updates, ['o1:declined', 'o2:declined'], 'a site\'s own card that answers it runs nothing');
  assert.equal(context.memory.approvedKinds.size, 0);
});

test('a visitor who declines that card runs nothing, and Auto does not count it as a block', async () => {
  const { context, cards, updates } = handedToVisitor('decline');
  for (let n = 0; n < 4; n += 1) {
    assert.deepEqual(await gateToolCall(context, CALL), { refusal: DECLINED, turnedDown: true });
  }
  assert.deepEqual(updates, ['o1:declined', 'o1:declined', 'o1:declined', 'o1:declined']);
  assert.deepEqual(cards.map((card) => card.fellBack), [false, false, false, false], 'the chat stays in Auto');
  assert.equal(context.memory.blocks, 0);
});
