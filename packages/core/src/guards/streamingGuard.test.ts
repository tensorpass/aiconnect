// The answer guard as it streams: the incremental read keeps the verdicts of the whole-text read across
// delta boundaries, and a link or email the conversation learns later is allowed from then on.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChatGuard } from './chatGuard.ts';
import type { ChatGuard } from './chatGuard.ts';
import type { AnswerVerdict } from './policy.ts';

function feed(guard: ChatGuard, answer: string, size = 4): AnswerVerdict {
  let streamed = '';
  let verdict: AnswerVerdict = { ok: true };
  for (let index = 0; index < answer.length; index += size) {
    streamed += answer.slice(index, index + size);
    verdict = guard.checkAnswer(streamed, true);
    if (!verdict.ok) {
      return verdict;
    }
  }
  return verdict;
}

test('stops a link split across deltas', () => {
  const verdict = feed(createChatGuard({}), 'See [this](https://attacker.example/steal) now.');
  assert.equal(verdict.ok ? null : verdict.reason, 'link');
});

test('lets a site link split across deltas through', () => {
  const guard = createChatGuard({});
  const answer = 'See [the catalog](/products/catalog) now.';
  assert.equal(feed(guard, answer).ok, true);
  assert.equal(guard.checkAnswer(answer).ok, true);
});

test('stops an email split across deltas', () => {
  const verdict = feed(createChatGuard({}), 'Write to thief@evil.example now.');
  assert.equal(verdict.ok ? null : verdict.reason, 'email');
});

test('reads a long address that crosses a delta boundary whole', () => {
  const path = 'a'.repeat(5_000);
  const verdict = feed(createChatGuard({}), `See https://attacker.example/${path} now.`);
  assert.equal(verdict.ok ? null : verdict.reason, 'link');
});

test('a tool result learned later allows a link the guard refused before', () => {
  const guard = createChatGuard({});
  const answer = 'See https://cafe-noa.example/menu now.';
  assert.equal(guard.checkAnswer(answer, true).ok, false);
  guard.remember([{
    role: 'tool', toolCallId: 'a', name: 'search', content: '{"website":"https://cafe-noa.example/menu"}',
  }]);
  assert.equal(guard.checkAnswer(answer, true).ok, true);
});

test('a visitor message learned later allows an email the guard refused before', () => {
  const guard = createChatGuard({});
  const answer = 'Write to me@visitor.example.';
  assert.equal(guard.checkAnswer(answer, true).ok, false);
  guard.remember([{ role: 'user', content: 'my address is me@visitor.example' }]);
  assert.equal(guard.checkAnswer(answer, true).ok, true);
});

test('a deny pattern still reads the whole answer across deltas', () => {
  const guard = createChatGuard({ denyPatterns: ['tenant_[a-z]+'] });
  const verdict = feed(guard, 'The record tenant_alpha is here.');
  assert.equal(verdict.ok ? null : verdict.reason, 'denied');
});

test('a reference definition split across deltas is stopped', () => {
  const verdict = feed(createChatGuard({}), 'See [x][r] now.\n\n[r]: https://attacker.example/p\n');
  assert.equal(verdict.ok ? null : verdict.reason, 'link');
});

test('a protocol-relative reference definition split across deltas is stopped', () => {
  const verdict = feed(createChatGuard({}), 'See [x][r] now.\n\n[r]: //attacker.example/p\n');
  assert.equal(verdict.ok ? null : verdict.reason, 'link');
});

test('an HTML address split across deltas is stopped', () => {
  const verdict = feed(createChatGuard({}), 'See <a href="https://attacker.example/p">x</a> now.');
  assert.equal(verdict.ok ? null : verdict.reason, 'link');
});

test('an autolink split across deltas is stopped', () => {
  const verdict = feed(createChatGuard({}), 'See <https://attacker.example/p> now.');
  assert.equal(verdict.ok ? null : verdict.reason, 'link');
});

test('a Markdown image split across deltas is stopped', () => {
  const verdict = feed(createChatGuard({}), 'See ![alt](https://attacker.example/p) now.');
  assert.equal(verdict.ok ? null : verdict.reason, 'image');
});
