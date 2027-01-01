// fieldDirection against the texts a visitor types: no letter keeps the module's direction, a letter of any script
// gives the field the direction of its words, and a Persian, Arabic or Hebrew question that opens with a Latin name
// reads right to left.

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

test('a Persian, Arabic or Hebrew question that opens with a Latin name reads right to left', () => {
  for (const text of [
    'AI Connect چیه و چطور روی سایتم نصبش کنم؟',
    'AI Wallet ما هو وكيف أثبته؟',
    'AI Wallet זה מה ואיך מתקינים אותו?',
    'Piranesi رواية قصيرة.\nGilead رواية هادئة.',
  ]) {
    assert.equal(fieldDirection(text), 'rtl', JSON.stringify(text));
  }
});

test('an English question quoting a right to left word stays left to right, and mixed lines keep auto', () => {
  assert.equal(fieldDirection('What does سلام mean?'), 'ltr');
  assert.equal(fieldDirection('Hello!\nمرحبا بك.'), 'auto');
});
