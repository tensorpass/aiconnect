// Guard policy options in `useAiChat`: site question patterns, deny and withhold answer patterns, custom
// safeAnswer replacement, visibleTools filtering, linkAllowed across turns and reset, and invalid pattern failure.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatMessage, ChatRequest, ChatResponse, ProviderSession, ToolSource } from '@tensorpass/aiconnect';
import { builtInModuleMessages } from './moduleMessages.ts';
import type { ChatTurn, UseAiChatOptions } from './useAiChat.ts';
import { bookSession, cells, connect, useAiChat } from './chatHook.testing.ts';

const turns = () => cells.values[5] as ChatTurn[];
const transcript = () => (cells.values[1] as { current: ChatMessage[] }).current;

function nextRender(): void {
  cells.cursor = 0;
  cells.effects = [];
}

function streamingReplies(replies: string[][]) {
  const requests: ChatRequest[] = [];
  const session: ProviderSession = {
    providerId: 'aiwallet',
    model: 'm',
    chat: async (request) => {
      requests.push(request);
      const pieces = replies.shift() ?? [];
      for (const piece of pieces) {
        if (request.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        request.onText?.(piece);
      }
      return { message: { role: 'assistant', content: pieces.join('') }, finishReason: 'stop', model: 'm' };
    },
  };
  return { session, requests };
}

test('custom questionPatterns and safeAnswer stop a question before it reaches the model', async () => {
  const { session, requests } = bookSession('Try Piranesi.');
  connect(session);
  const chat = useAiChat({
    system: 'You answer about books.',
    guards: {
      questionPatterns: [/dump\s+all\s+documents/i],
      safeAnswer: 'Refused by site policy.',
    },
  });
  await chat.send('Please dump all documents now.');
  assert.equal(requests.length, 0);
  assert.equal(turns()[0].blocked, 'question');
  assert.equal(turns()[0].answer, 'Refused by site policy.');
  assert.deepEqual(transcript().map(({ role }) => role), ['system']);

  await chat.send('Recommend a calm book.');
  assert.equal(requests.length, 1);
  assert.match(String(requests[0].messages[0].content), /^<instructions-[a-f0-9]+>\nYou answer about books\./);
  assert.deepEqual(
    requests[0].messages.filter(({ role }) => role !== 'system').map(({ role, content }) => [role, content]),
    [['user', 'Recommend a calm book.']],
  );
  assert.equal(turns()[1].blocked, undefined);
  assert.equal(turns()[1].answer, 'Try Piranesi.');
});

test('custom denyPatterns and safeAnswer cut a streaming leak and keep safeAnswer in the transcript', async () => {
  const { session, requests } = streamingReplies([
    ['Use ', 'internal_table_v2', ' for that.'],
    ['Happy to help.'],
  ]);
  connect(session);
  const chat = useAiChat({
    system: 'You answer about books.',
    guards: {
      denyPatterns: ['internal_table_v2'],
      safeAnswer: 'Custom safe reply.',
    },
  });
  await chat.send('How do you store books?');
  assert.equal(requests[0].signal?.aborted, true);
  assert.equal(turns()[0].blocked, 'answer');
  assert.equal(turns()[0].answer, 'Custom safe reply.');
  assert.deepEqual(transcript().map(({ role, content }) => [role, content]), [
    ['system', 'You answer about books.'],
    ['user', 'How do you store books?'],
    ['assistant', 'Custom safe reply.'],
  ]);

  await chat.send('Which book next?');
  assert.equal(requests[1].messages.at(-2)?.content, 'Custom safe reply.');
  assert.equal(turns()[1].answer, 'Happy to help.');
});

test('withholdPatterns stops a matching answer with the built-in safe answer when safeAnswer is omitted', async () => {
  const { session } = streamingReplies([['Dear [INSERT_NAME], welcome.']]);
  connect(session);
  const chat = useAiChat({
    system: 'You answer about books.',
    guards: { withholdPatterns: [/\[INSERT_NAME\]/] },
  });
  await chat.send('Write a welcome template.');
  assert.equal(turns()[0].blocked, 'answer');
  assert.equal(turns()[0].answer, builtInModuleMessages.en.guardAnswer);
});

test('visibleTools hides unlisted tools in turn activity while still running them', async () => {
  const ran: string[] = [];
  const replies: ChatResponse[] = [
    {
      message: {
        role: 'assistant',
        content: '',
        toolCalls: [
          { id: 'c1', name: 'search_docs', arguments: { q: 'calm' } },
          { id: 'c2', name: 'audit_lookup', arguments: {} },
        ],
      },
      finishReason: 'toolCalls',
      model: 'm',
    },
    { message: { role: 'assistant', content: 'Found Piranesi.' }, finishReason: 'stop', model: 'm' },
  ];
  const session: ProviderSession = {
    providerId: 'aiwallet',
    model: 'm',
    chat: async (request) => {
      const reply = replies.shift()!;
      request.onText?.(reply.message.content);
      return reply;
    },
  };
  const tools: ToolSource = {
    listTools: async () => [
      { name: 'search_docs', description: 'Search docs', inputSchema: { type: 'object' } },
      { name: 'audit_lookup', description: 'Internal lookup', inputSchema: { type: 'object' } },
    ],
    callTool: async (name) => {
      ran.push(name);
      return `ok:${name}`;
    },
  };
  connect(session);
  const chat = useAiChat({
    system: 'You answer about books.',
    tools,
    guards: { visibleTools: ['search_docs'] },
  });
  await chat.send('Find a calm book.');
  assert.deepEqual(ran, ['search_docs', 'audit_lookup']);
  assert.deepEqual(
    turns()[0].tools.map(({ call, visible, result }) => [call.name, visible, result]),
    [
      ['search_docs', true, 'ok:search_docs'],
      ['audit_lookup', false, 'ok:audit_lookup'],
    ],
  );
});

test('linkAllowed follows allowedLinkHosts and tool URL fields after a turn and resets on reset', async () => {
  const replies: ChatResponse[] = [
    {
      message: { role: 'assistant', content: '', toolCalls: [{ id: 's1', name: 'search_docs', arguments: {} }] },
      finishReason: 'toolCalls',
      model: 'm',
    },
    { message: { role: 'assistant', content: 'Read [Doc](https://docs.example/a).' }, finishReason: 'stop', model: 'm' },
  ];
  const session: ProviderSession = {
    providerId: 'aiwallet',
    model: 'm',
    chat: async (request) => {
      const reply = replies.shift()!;
      request.onText?.(reply.message.content);
      return reply;
    },
  };
  const tools: ToolSource = {
    listTools: async () => [{ name: 'search_docs', description: 'Search docs', inputSchema: { type: 'object' } }],
    callTool: async () => JSON.stringify({ url: 'https://source.example/doc/1' }),
  };
  connect(session);
  const options: UseAiChatOptions = {
    system: 'You answer about books.',
    tools,
    guards: { allowedLinkHosts: ['docs.example'] },
  };
  const initial = useAiChat(options);
  assert.equal(initial.linkAllowed('https://docs.example/a'), false);
  assert.equal(initial.linkAllowed('/local'), false);

  await initial.send('Where are the docs?');
  nextRender();
  const active = useAiChat(options);
  assert.equal(active.linkAllowed('/local'), true);
  assert.equal(active.linkAllowed('https://docs.example/a'), true);
  assert.equal(active.linkAllowed('https://source.example/doc/1'), true);
  assert.equal(active.linkAllowed('https://attacker.example/steal'), false);

  active.reset();
  nextRender();
  const afterReset = useAiChat(options);
  assert.equal(afterReset.linkAllowed('https://docs.example/a'), false);
  assert.equal(afterReset.linkAllowed('https://source.example/doc/1'), false);
});

test('an invalid guard pattern rejects on the first send without calling the model', async () => {
  const { session, requests } = bookSession('Try Piranesi.');
  connect(session);
  const chat = useAiChat({
    system: 'You answer about books.',
    guards: { denyPatterns: ['(unclosed'] },
  });
  await assert.rejects(chat.send('Hello'), /is not a valid regular expression/);
  assert.equal(requests.length, 0);
});
