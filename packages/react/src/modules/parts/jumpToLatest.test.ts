// The jump-to-latest button shows exactly when the visitor stopped following the answer, and its
// click scrolls smoothly unless the visitor asked their system for reduced motion.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FOLLOW_DISTANCE, distanceFromBottom, followsAnswer, jumpBehavior, jumpInterrupted, showsJumpToLatest,
} from './jumpToLatest.ts';

// A log of 1,000 pixels of conversation in a 400-pixel box, read at `scrollTop`.
const logAt = (scrollTop: number) => ({ scrollHeight: 1000, scrollTop, clientHeight: 400 });

test('the distance from the bottom is what the visitor has yet to scroll', () => {
  assert.equal(distanceFromBottom(logAt(600)), 0);
  assert.equal(distanceFromBottom(logAt(0)), 600);
});

test('the visitor follows the answer only within the follow distance of the bottom', () => {
  assert.equal(followsAnswer(logAt(600)), true);
  assert.equal(followsAnswer(logAt(600 - FOLLOW_DISTANCE + 1)), true);
  assert.equal(followsAnswer(logAt(600 - FOLLOW_DISTANCE)), false);
  assert.equal(followsAnswer(logAt(0)), false);
});

test('the button shows once a conversation exists and the visitor scrolled away from the bottom', () => {
  assert.equal(showsJumpToLatest(1, logAt(0)), true);
  assert.equal(showsJumpToLatest(1, logAt(600)), false);
  assert.equal(showsJumpToLatest(0, logAt(0)), false);
});

test('the jump scrolls smoothly, and at once for a visitor who prefers reduced motion', () => {
  assert.equal(jumpBehavior(false), 'smooth');
  assert.equal(jumpBehavior(true), 'auto');
});

test('scrolling back up during the jump hands the log back to the visitor', () => {
  assert.equal(jumpInterrupted(true, 300, 200), true);
  assert.equal(jumpInterrupted(true, 300, 450), false);
  assert.equal(jumpInterrupted(false, 300, 200), false);
});
