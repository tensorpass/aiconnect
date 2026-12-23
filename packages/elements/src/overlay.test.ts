// The variant attribute of <aiconnect-chat> picks the form that opens over the page; a name that is no form,
// including an inherited property such as constructor or __proto__, picks none.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { overlayOf } from './overlay.ts';

test('the overlay variants pick their own chat form', () => {
  const forms = ['panel', 'popup', 'page'].map((variant) => overlayOf(variant));
  for (const form of forms) {
    assert.equal(typeof form, 'function');
  }
  assert.equal(new Set(forms).size, 3);
  assert.equal(overlayOf('inline'), undefined);
  assert.equal(overlayOf('Panel'), undefined);
});

test('a variant named after a prototype property picks no form', () => {
  for (const variant of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.equal(overlayOf(variant), undefined, variant);
  }
});
