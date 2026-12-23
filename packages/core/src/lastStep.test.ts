import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChatGuard, GuardStop } from './guards/chatGuard.ts';
import { runConversation } from './toolLoop.ts';
import type { ChatMessage, ChatRequest, ChatResponse, ProviderSession, ToolCall, ToolSource } from './types.ts';

// Words of the note, which the tests look for in what the model read.
const NOTE = /You have no tool calls left/;
const SEARCH: ToolCall = { id: 'a', name: 'search', arguments: {} };
const CALLS: ChatResponse['message'] = { role: 'assistant', content: '', toolCalls: [SEARCH] };
const DONE: ChatResponse['message'] = { role: 'assistant', content: 'Done.' };
const SITE: ChatMessage = { role: 'system', content: 'You list events.' };
const QUESTION: ChatMessage = { role: 'user', content: 'What is on?' };
// A conversation whose last answer holds a call without a result, as a page that loaded while it ran leaves it.
const WAITING: ChatMessage[] = [SITE, QUESTION, CALLS];

const tools: ToolSource = {
  listTools: async () => [{ name: 'search', description: 'Search', inputSchema: { type: 'object' } }],
  callTool: async () => 'none',
};

function scripted(...replies: ChatResponse['message'][]): ProviderSession & { requests: ChatRequest[] } {
  const requests: ChatRequest[] = [];
  return {
    providerId: 'test',
    model: 'test',
    requests,
    chat: async (request) => {
      requests.push(request);
      return { message: replies.shift()! };
    },
  };
}

const noted = (request: ChatRequest) => NOTE.test(JSON.stringify(request.messages));

test('the last step tells the model after the site\'s instructions that no call is left', async () => {
  const session = scripted(CALLS, DONE);
  const messages = [SITE, QUESTION];
  const added = await runConversation({ session, tools, messages, maxSteps: 2 });
  assert.equal(noted(session.requests[0]), false);
  const [system, ...rest] = session.requests[1].messages;
  assert.match(String(system.content), /^You list events\.\n\nYou have no tool calls left/);
  assert.match(String(system.content), /tell the visitor what you did not check or did not do/);
  assert.match(String(system.content), /already answer the whole question, answer normally/);
  assert.deepEqual(rest.map((message) => message.role), ['user', 'assistant', 'tool']);
  assert.deepEqual(messages, [{ role: 'system', content: 'You list events.' }, QUESTION]);
  assert.deepEqual(added.map((message) => message.role), ['assistant', 'tool', 'assistant']);
  assert.doesNotMatch(JSON.stringify(added), NOTE);
});

test('a conversation without instructions gets the note as its first message', async () => {
  const session = scripted(CALLS, DONE);
  await runConversation({ session, tools, messages: [QUESTION], maxSteps: 2 });
  const [first, second] = session.requests[1].messages;
  assert.equal(first.role, 'system');
  assert.match(String(first.content), NOTE);
  assert.deepEqual(second, QUESTION);
});

test('a model that concludes before the last step is told nothing', async () => {
  const session = scripted(CALLS, DONE);
  await runConversation({ session, tools, messages: [SITE, QUESTION], maxSteps: 3 });
  assert.deepEqual(session.requests.map(noted), [false, false]);
});

test('a run of one step in which nothing ran has no note', async () => {
  const session = scripted(DONE);
  await runConversation({ session, tools, messages: [SITE, QUESTION], maxSteps: 1 });
  assert.deepEqual(session.requests.map(noted), [false]);
});

test('a run without tools has no note, even once it answered waiting calls', async () => {
  const session = scripted(DONE);
  const added = await runConversation({ session, messages: WAITING, maxSteps: 1 });
  assert.equal(added[0].role, 'tool');
  assert.deepEqual(session.requests.map(noted), [false]);
});

test('a run of one step that answered waiting calls says that no call is left', async () => {
  const session = scripted(DONE);
  await runConversation({ session, tools, messages: WAITING, maxSteps: 1 });
  assert.deepEqual(session.requests.map(noted), [true]);
});

test('a run of one step that ran an allowed call says that no call is left', async () => {
  const session = scripted(DONE);
  await runConversation({ session, tools, messages: [SITE, QUESTION], allowedCall: SEARCH, maxSteps: 1 });
  assert.deepEqual(session.requests.map(noted), [true]);
});

test('with a guard, the note is inside the salted instructions and the answer is checked as before', async () => {
  const guard = createChatGuard();
  const session = scripted(CALLS, DONE);
  const added = await runConversation({ session, tools, guard, messages: [SITE, QUESTION], maxSteps: 2 });
  const system = String(session.requests[1].messages[0].content);
  const [instructions] = system.split(`\n</instructions-${guard.salt}>`);
  assert.ok(instructions.startsWith(`<instructions-${guard.salt}>\nYou list events.\n\n`));
  assert.match(instructions, NOTE);
  assert.match(instructions, /Rules of this conversation:/);
  assert.equal(added.at(-1)?.content, 'Done.');
  const leaking = scripted(CALLS, { role: 'assistant', content: `The code is ${guard.salt}` });
  await assert.rejects(
    runConversation({ session: leaking, tools, guard, messages: [SITE, QUESTION], maxSteps: 2 }),
    (error) => error instanceof GuardStop && error.reason === 'salt',
  );
});
