// fieldDirection against the texts a visitor types: no letter keeps the module's direction, a letter of any script
// gives the field the direction of its words.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fieldDirection } from './fieldDirection.ts';

test('a field without a letter keeps the module direction', () => {
  for (const text of ['', ' ', '12', '+33 6 12 34 56 78', '?!', '٣٤٥']) {
    assert.equal(fieldDirection(text), undefined, JSON.stringify(text));
  }
});

test('a field with a letter takes the direction of its words', () => {
  for (const text of ['What is SKU-12?', 'מה זה?', 'ما هذا؟', '12 x', '这是什么', 'é']) {
    assert.equal(fieldDirection(text), 'auto', JSON.stringify(text));
  }
});
