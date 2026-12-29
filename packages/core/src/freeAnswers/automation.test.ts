// A person's hand on the page, which the free answers wait for (automation.ts): a click from before the chat loaded,
// which the browser counted, and the press of a screen reader, which gives a click and no pointerdown.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handSeenOnPage, watchHand } from './automation.ts';

type Listener = (event: { isTrusted: boolean }) => void;

// A page as the watch reads it, with the browser's count of its trusted events.
const listeners = new Map<string, Listener>();
Object.assign(globalThis, {
  document: {
    addEventListener: (name: string, listener: Listener) => listeners.set(name, listener),
    removeEventListener: (name: string) => listeners.delete(name),
  },
});
const countOf = (counts?: Record<string, number>) => {
  Object.defineProperty(performance, 'eventCounts', {
    configurable: true, value: counts && new Map(Object.entries(counts)),
  });
};

test('a click the browser counted before the SDK loaded is a person\'s, and an untouched page has none', () => {
  watchHand();
  countOf({ click: 0, keydown: 0, pointerdown: 0, pointerover: 4 });
  assert.equal(handSeenOnPage(), false);
  countOf({ click: 1, keydown: 0, pointerdown: 0, pointerover: 4 });
  assert.equal(handSeenOnPage(), true);
  // Safari before 26.2 counts nothing.
  countOf(undefined);
  assert.equal(handSeenOnPage(), false);
});

test('a click with no pointerdown is a person\'s, as a screen reader gives it, and a script\'s click is not', () => {
  listeners.get('click')?.({ isTrusted: false });
  assert.equal(handSeenOnPage(), false);
  listeners.get('click')?.({ isTrusted: true });
  assert.equal(handSeenOnPage(), true);
});
