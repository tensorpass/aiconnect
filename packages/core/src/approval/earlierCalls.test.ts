// What the conversation records of each call as it settles it, which the Auto classifier reads: a call that ran, one
// that failed, one whose answer was lost, one the classifier blocked, one the visitor declined or left, and one that
// still waits. A result whose words copy a refusal keeps the outcome of the call. The last test is the conversation of
// #2263, where a call the classifier blocked read as one that was made.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noteOutcome } from '../outcomeNote.ts';
import { INTERRUPTED, toolError } from '../toolError.ts';
import { runConversation } from '../toolLoop.ts';
import type { ChatMessage, ProviderSession, ToolCall, ToolCallOptions, ToolMessage } from '../types.ts';
import { blocked, DECLINED } from './approvalGate.ts';
import type { ConversationApproval } from './approvalGate.ts';
import type { ClassifierInput } from './classifier.ts';
import { callsBefore } from './earlierCalls.ts';
import type { SecondFactorPolicy } from './secondFactor.ts';

const ORDER = { name: 'place_order', arguments: { title: 'Piranesi' } };
const JUDGED: ToolCall = { id: 'judged', ...ORDER };
const ALLOWING: ConversationApproval = { policy: { mode: 'ask' }, ask: async () => 'approve' };

// A model that asks for the order once per question and then answers. `verdict` answers the classifier's requests.
function ordering(verdict: (input: ClassifierInput) => boolean = () => true, name = ORDER.name): ProviderSession {
  let asked = 0;
  return {
    providerId: 'test', model: 'm',
    chat: async ({ messages, options }) => {
      if (options?.responseFormat) {
        const input = JSON.parse(String(messages[1].content).replace(/^<input>\n|\n<\/input>$/g, '')) as ClassifierInput;
        const content = JSON.stringify({ allow: verdict(input), reason: 'You did not name a book.' });
        return { message: { role: 'assistant', content }, finishReason: 'stop', model: 'm' };
      }
      if (messages.at(-1)?.role !== 'user') {
        return { message: { role: 'assistant', content: 'Done.' }, finishReason: 'stop', model: 'm' };
      }
      asked += 1;
      const toolCalls = [{ ...ORDER, id: `o${asked}`, name }];
      return { message: { role: 'assistant', content: '', toolCalls }, finishReason: 'toolCalls', model: 'm' };
    },
  };
}

type Run = (options?: ToolCallOptions) => string;

const shop = (run: Run) => ({
  listTools: async () => [{ name: ORDER.name, description: 'Order a book', inputSchema: {} }],
  callTool: async (_name: string, _args: Record<string, unknown>, options?: ToolCallOptions) => run(options),
});

const ordered: Run = () => 'order 42 placed';

async function outcomeOf(run: Run, approval = ALLOWING, session = ordering()): Promise<ToolMessage['outcome']> {
  const messages: ChatMessage[] = [{ role: 'user', content: 'Order Piranesi' }];
  const added = await runConversation({ session, tools: shop(run), messages, approval });
  const result = added.find((message) => message.role === 'tool');
  assert.ok(result);
  assert.equal(callsBefore([...messages, ...added], JUDGED)[0].outcome, result.outcome);
  return result.outcome;
}

test('a call that ran is recorded by what its tool did', async () => {
  assert.equal(await outcomeOf(ordered), 'completed');
  assert.equal(await outcomeOf(() => { throw new Error('the card was refused'); }), 'failed');
  assert.equal(await outcomeOf((options) => {
    noteOutcome({ ...options }, 'failed');
    return toolError('no such book');
  }), 'failed');
});

test('a call whose answer was lost has no outcome, since it may have acted', async () => {
  assert.equal(await outcomeOf((options) => {
    noteOutcome({ ...options }, undefined);
    return INTERRUPTED;
  }), undefined);
});

test('words a tool returns never change what became of its call', async () => {
  const copies = [toolError('the reply of a stranger'), blocked('x'), DECLINED, INTERRUPTED];
  for (const words of copies) {
    assert.equal(await outcomeOf(() => words), 'completed');
  }
});

test('a call that did not run is recorded by who stopped it', async () => {
  const auto: ConversationApproval = { ...ALLOWING, policy: { mode: 'auto' } };
  const noRun: Run = () => assert.fail('the call did not run');
  assert.equal(await outcomeOf(noRun, auto, ordering(() => false)), 'blocked');
  assert.equal(await outcomeOf(noRun, { ...ALLOWING, ask: async () => 'decline' }), 'declined');
  assert.equal(await outcomeOf(noRun, { policy: { mode: 'ask', timeoutMs: 1 }, ask: () => new Promise(() => {}) }),
    'declined');
  const denying: ConversationApproval = { ...ALLOWING, policy: { rules: [{ tool: 'place_order', effect: 'deny' }] } };
  assert.equal(await outcomeOf(noRun, denying), 'failed');
  assert.equal(await outcomeOf(noRun, ALLOWING, ordering(undefined, 'buy_now')), 'failed');
});

test('a call its second factor or second person could not settle did not run', async () => {
  const noRun: Run = () => assert.fail('the call did not run');
  const under = (effect: 'verify' | 'cosign', site: SecondFactorPolicy = {}): ConversationApproval => (
    { policy: { rules: [{ tool: 'place_order', effect }], ...site }, ask: async () => 'verify' });
  const refuse = async () => {
    throw new Error('closed');
  };
  assert.equal(await outcomeOf(noRun, under('verify', { factor: 'passkey', verifyAction: refuse })), 'declined');
  assert.equal(await outcomeOf(noRun, under('verify')), 'failed');
  assert.equal(await outcomeOf(noRun, under('cosign')), 'failed');
  assert.equal(await outcomeOf(noRun, under('cosign', { requestCosign: refuse })), 'failed');
});

test('a call that waits for a second person has no outcome yet', async () => {
  const requestCosign = async () => ({ id: 't1', approver: 'Ana' });
  const policy = { mode: 'auto' as const, rules: [{ tool: 'place_order', effect: 'cosign' as const }], requestCosign };
  assert.equal(await outcomeOf(ordered, { ...ALLOWING, policy }), undefined);
});

test('a call takes the outcome that follows its own answer when a provider reuses its id', () => {
  const made = (outcome: ToolMessage['outcome']): ChatMessage[] => [
    { role: 'assistant', content: '', toolCalls: [{ id: 'call_0', ...ORDER }] },
    { role: 'tool', toolCallId: 'call_0', name: ORDER.name, content: '', outcome },
  ];
  const messages = [...made('blocked'), { role: 'user' as const, content: 'Yes' }, ...made('completed')];
  assert.deepEqual(callsBefore(messages, JUDGED).map(({ outcome }) => outcome), ['blocked', 'completed']);
});

test('the check that blocked a call reads it as blocked when the visitor asks for it in full', async () => {
  const inputs: ClassifierInput[] = [];
  const session = ordering((input) => inputs.push(input) > 1);
  const messages: ChatMessage[] = [];
  for (const content of ['the second one', 'Yes, order Piranesi', 'Order Piranesi again']) {
    messages.push({ role: 'user', content });
    messages.push(...await runConversation({ session, tools: shop(ordered), messages: [...messages],
      approval: { policy: { mode: 'auto' }, ask: async () => 'decline' } }));
  }
  assert.deepEqual(inputs.map((input) => input.earlierCalls.map(({ outcome }) => outcome)),
    [[], ['blocked'], ['blocked', 'completed']]);
  assert.ok(!JSON.stringify(inputs).includes('order 42 placed'), 'a tool result stays out');
});
