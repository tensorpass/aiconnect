// Check the local session against the SDK and the actual in-memory tools, including both approval decisions.

import assert from 'node:assert/strict';
import test from 'node:test';
import { finalAnswer, runConversation } from '@tensorpass/aiconnect';
import { placedOrders, shopTools } from '../shopTools.ts';
import { COPY } from './copy.ts';
import { localModel, SimulatedTimeout } from './model.ts';

const messages = [{ role: 'user' as const, content: 'Bookshop' }];

test('the three prompts search without approval and stream their full answers', async () => {
  for (const [prompt, title] of ['Piranesi', 'Project Hail Mary', 'The Hobbit'].entries()) {
    const pieces: string[] = [];
    const turns = await runConversation({
      session: localModel({ prompt }, COPY.en, 0), tools: shopTools, messages,
      approval: { policy: { mode: 'ask' }, ask: async () => assert.fail('Read-only search asked for approval') },
      onText: (delta) => pieces.push(delta),
    });
    assert.ok(pieces.length > 1);
    assert.ok(pieces.join('').startsWith(title));
    assert.equal(pieces.join(''), finalAnswer(turns)?.content);
  }
});

test('only an approved call reaches the order tool', async () => {
  for (const decision of ['decline', 'approve'] as const) {
    const turns = await runConversation({
      session: localModel({ prompt: 0, order: 'Piranesi' }, COPY.en, 0), tools: shopTools, messages,
      approval: { policy: { mode: 'ask' }, ask: async () => decision },
    });
    assert.equal(placedOrders.length, decision === 'approve' ? 1 : 0);
    const answer = finalAnswer(turns)?.content;
    assert.equal(answer, decision === 'approve' ? 'Demo order #1 · Piranesi × 1' : COPY.en.skipped);
  }
  placedOrders.length = 0;
});

test('a timeout precedes the call and stopping cuts off later pieces', async () => {
  await assert.rejects(runConversation({
    session: localModel({ prompt: 0, fail: true }, COPY.en, 0), messages, tools: shopTools,
    onToolCall: () => assert.fail('No call expected'),
  }), SimulatedTimeout);
  const controller = new AbortController();
  const pieces: string[] = [];
  await assert.rejects(runConversation({
    session: localModel({ prompt: 0 }, COPY.en, 0), messages, tools: shopTools, signal: controller.signal,
    onText: (piece) => {
      pieces.push(piece);
      controller.abort();
    },
  }), { name: 'AbortError' });
  assert.equal(pieces.length, 1);
});
