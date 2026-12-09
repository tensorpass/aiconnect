// isImeKey against the key presses each browser sends for an input method's Enter and Escape.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isImeKey } from './inputMethod.ts';

test('a plain Enter or Escape belongs to the page', () => {
  assert.equal(isImeKey({ isComposing: false, keyCode: 13 }), false);
  assert.equal(isImeKey({ isComposing: false, keyCode: 27 }), false);
});

test('a key press during a composition belongs to the input method', () => {
  // Chrome and Firefox: the press comes while the composition runs.
  assert.equal(isImeKey({ isComposing: true, keyCode: 229 }), true);
  // Safari: the composition has ended by then, and only the key code names the input method.
  assert.equal(isImeKey({ isComposing: false, keyCode: 229 }), true);
});
