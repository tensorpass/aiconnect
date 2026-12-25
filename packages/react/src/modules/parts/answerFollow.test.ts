// Where the log scrolls while it follows the latest answer: to its end while the turn fits, then to the turn's
// start once, so a long answer is read from its first line (#1318).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { followStep } from './answerFollow.ts';

test('a turn that fits in the log is followed to the end of the log', () => {
  // A log of 500 pixels whose content is 900 tall, the last turn starting at 600: the end, 400, shows all of it.
  assert.deepEqual(followStep({ scrollHeight: 900, clientHeight: 500 }, 600, false), { top: 400, stops: false });
  assert.deepEqual(followStep({ scrollHeight: 900, clientHeight: 500 }, 400, false), { top: 400, stops: false });
});

test('a turn taller than the log stops at its start, so the start of a long answer stays in view', () => {
  // The answer grew: the end is at 1,300, past the turn's start at 600, so the log stops at 600.
  assert.deepEqual(followStep({ scrollHeight: 1800, clientHeight: 500 }, 600, false), { top: 600, stops: true });
});

test('once the turn\'s start was shown, reaching the end again follows the answer to its end', () => {
  assert.deepEqual(followStep({ scrollHeight: 1800, clientHeight: 500 }, 600, true), { top: 1300, stops: false });
});

test('a log whose content fits stays at its top', () => {
  assert.deepEqual(followStep({ scrollHeight: 300, clientHeight: 500 }, 120, false), { top: 0, stops: false });
});

test('the first turn of a conversation taller than the log stops at its own start', () => {
  assert.deepEqual(followStep({ scrollHeight: 2000, clientHeight: 500 }, 16, false), { top: 16, stops: true });
});
