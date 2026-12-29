// The lines a screen reader says of a finished answer: the words of each block with no Markdown mark.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spokenAnswer } from './spokenAnswer.ts';

test('paragraphs, headings and links are said as their words', () => {
  assert.deepEqual(spokenAnswer('## Tonight\n\nTry **Piranesi**, by [Susanna Clarke](https://shop.example/clarke).'),
    ['Tonight', 'Try Piranesi, by Susanna Clarke.']);
});

test('a list is said item by item, with the numbers of an ordered one and the lists inside it', () => {
  assert.deepEqual(spokenAnswer('3. Piranesi\n   - calm\n4. Gilead'), ['3. Piranesi', 'calm', '4. Gilead']);
});

test('a table is said row by row, and a quotation and a code block as their text', () => {
  assert.deepEqual(spokenAnswer('| Book | Pages |\n| --- | --- |\n| Piranesi | 272 |'),
    ['Book, Pages', 'Piranesi, 272']);
  assert.deepEqual(spokenAnswer('> A quiet book.\n\n---\n\n```js\nread();\n```'), ['A quiet book.', 'read();']);
});

test('an answer with no words says nothing', () => {
  assert.deepEqual(spokenAnswer(''), []);
});
