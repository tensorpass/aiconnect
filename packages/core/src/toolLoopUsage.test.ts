// The usage hook of the conversation loop: the tokens each answer of the model used, as its provider
// counted them, reported step by step, and nothing for a provider that counts none.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runConversation } from './toolLoop.ts';
import type { ChatResponse, ProviderSession, ToolCall, ToolSource } from './types.ts';

const SEARCH: ToolCall = { id: 'a', name: 'search', arguments: { q: 'calm' } };

const tools: ToolSource = {
  listTools: async () => [{ name: 'search', description: 'Search', inputSchema: { type: 'object' } }],
  callTool: async (name, args) => `${name}:${JSON.stringify(args)}`,
};

test('onUsage reports the tokens of each step, and nothing when the provider counts none', async () => {
  const replies: ChatResponse[] = [
    {
      message: { role: 'assistant', content: '', toolCalls: [SEARCH] }, finishReason: 'toolCalls', model: 'm1',
      usage: { inputTokens: 100, outputTokens: 10, cachedInputTokens: 40 },
    },
    {
      message: { role: 'assistant', content: 'Try Piranesi.' }, finishReason: 'stop', model: 'm1',
      usage: { inputTokens: 150, outputTokens: 20, cachedInputTokens: 90 },
    },
  ];
  const session: ProviderSession = {
    providerId: 'test', model: 'm1', chat: async () => replies.shift()!,
  };
  const reports: unknown[] = [];
  await runConversation({
    session, tools, messages: [{ role: 'user', content: 'a calm book' }],
    onUsage: (report) => reports.push(report),
  });
  assert.deepEqual(reports, [
    { model: 'm1', usage: { inputTokens: 100, outputTokens: 10, cachedInputTokens: 40 } },
    { model: 'm1', usage: { inputTokens: 150, outputTokens: 20, cachedInputTokens: 90 } },
  ]);
  const silent: ProviderSession = {
    providerId: 'test', model: 'm1',
    chat: async () => ({ message: { role: 'assistant', content: 'hi' }, finishReason: 'stop', model: 'm1' }),
  };
  await runConversation({
    session: silent, messages: [{ role: 'user', content: 'q' }],
    onUsage: (report) => reports.push(report),
  });
  assert.equal(reports.length, 2);
});
