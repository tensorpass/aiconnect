// The decision of a second person in the conversation the model reads (settledCosigns.ts): it takes the place of the
// wait of its own call alone, and leaves every message that already reads right the same object, since the answer guard
// remembers each message once.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ApprovalStatus, ChatMessage, ToolCall } from '@tensorpass/aiconnect';
import { waitingForApproval } from '@tensorpass/aiconnect/approval';
import { withSettledCosigns } from './settledCosigns.ts';
import { approvedOutcome } from './failures/signInEnded.ts';
import type { ChatTurn, ToolActivity } from './useAiChat.ts';

const call = (id: string): ToolCall => ({ id, name: 'refund_order', arguments: { order: 7 } });

const handed = (id: string, status: ApprovalStatus, result?: string): ToolActivity => ({
  call: call(id), result: null,
  approval: { status, ticket: { id: `ticket-${id}`, approver: 'Dana', expiresAt: 0 }, ...(result && { result }) },
});

const turnOf = (...tools: ToolActivity[]): ChatTurn[] => [{ question: 'Refund it', answer: '', tools }];

test('a second person can still approve an earlier turn after the next question loses the sign in', () => {
  const past = turnOf(handed('a', 'cosigning'));
  assert.equal(approvedOutcome([...past, ...turnOf()]), 'check');
  assert.equal(approvedOutcome([...turnOf(handed('a', 'refused')), ...turnOf()]), undefined);
});

test('sign out warns about actions a second person can approve or already approved', () => {
  for (const status of ['cosigning', 'cosigned', 'expired'] as const) {
    const action = handed('a', status);
    assert.equal(approvedOutcome(turnOf(action)), 'check');
    assert.equal(approvedOutcome([...turnOf(action), ...turnOf()]), 'check');
    assert.equal(approvedOutcome(turnOf({ ...action, visible: false })), undefined);
  }
  for (const status of ['refused', 'withdrawn'] as const) {
    assert.equal(approvedOutcome(turnOf(handed('a', status))), undefined);
  }
});

const conversation = (...ids: string[]): ChatMessage[] => [
  { role: 'system', content: 'You run a shop.' },
  { role: 'user', content: 'Refund it' },
  { role: 'assistant', content: '', toolCalls: ids.map(call) },
  ...ids.map((id): ChatMessage => (
    { role: 'tool', toolCallId: id, name: 'refund_order', content: waitingForApproval('Dana') })),
];

const resultOf = (messages: ChatMessage[], id: string) => messages.find(
  (message) => message.role === 'tool' && message.toolCallId === id)?.content;

test('a decision takes the place of the wait of its own call, and a call that waits keeps its wait', () => {
  const messages = conversation('a', 'b');
  const read = withSettledCosigns(messages, turnOf(handed('a', 'cosigned', 'Order 7 is refunded.'),
    handed('b', 'cosigning')));
  assert.equal(resultOf(read, 'a'),
    'Dana has approved this action since, and it ran. Its result: Order 7 is refunded.');
  assert.equal(resultOf(read, 'b'), waitingForApproval('Dana'));
  assert.deepEqual(read.slice(0, 3), messages.slice(0, 3));
});

test('a conversation no second person settled, or whose decisions are written, keeps its messages', () => {
  const messages = conversation('a');
  assert.equal(withSettledCosigns(messages, turnOf(handed('a', 'cosigning'))), messages);
  const declined: ToolActivity = { call: call('a'), result: null, approval: { status: 'expired' } };
  assert.equal(withSettledCosigns(messages, turnOf(declined)), messages);
  const turns = turnOf(handed('a', 'refused'));
  const written = withSettledCosigns(messages, turns);
  withSettledCosigns(written, turns).forEach((message, index) => assert.equal(message, written[index]));
});
