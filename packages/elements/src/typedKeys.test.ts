// The keys that stay in an element's own field and the ones the page still gets. The tests pass plain objects in place
// of keyboard events, since Node has none. The same keys in a real page are in apps/demo/e2e/pageShortcuts.e2e.ts.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isTypedInField } from './typedKeys.ts';
import type { TypedKey } from './typedKeys.ts';

const ROOT = { name: 'shadow root' } as unknown as Node;
const PAGE = { name: 'document' } as unknown as Node;

function press(key: string, { tag = 'TEXTAREA', root = ROOT, held = [] as string[] } = {}): TypedKey {
  const field = { tagName: tag, getRootNode: () => root } as unknown as EventTarget;
  return {
    key,
    ctrlKey: held.includes('Control'),
    metaKey: held.includes('Meta'),
    composedPath: () => [field],
    getModifierState: (name) => held.includes(name),
  };
}

test('a key typed in the chat or in the search bar stays there', () => {
  for (const key of ['/', 's', '?', ' ', 'ArrowLeft', 'Enter', 'Backspace']) {
    assert.equal(isTypedInField(press(key), ROOT), true, key);
    assert.equal(isTypedInField(press(key, { tag: 'INPUT' }), ROOT), true, key);
  }
});

test('Escape reaches the page, since the panel and the popup listen for it on the document', () => {
  assert.equal(isTypedInField(press('Escape'), ROOT), false);
});

test('Ctrl and Cmd shortcuts reach the page, and a character typed with AltGr does not', () => {
  assert.equal(isTypedInField(press('k', { held: ['Control'] }), ROOT), false);
  assert.equal(isTypedInField(press('k', { held: ['Meta'] }), ROOT), false);
  assert.equal(isTypedInField(press('/', { held: ['Control', 'AltGraph'] }), ROOT), true);
});

test('a key pressed on a button, or in a field the site adds itself, reaches the page', () => {
  assert.equal(isTypedInField(press('/', { tag: 'BUTTON' }), ROOT), false);
  assert.equal(isTypedInField(press('/', { root: PAGE }), ROOT), false);
});
