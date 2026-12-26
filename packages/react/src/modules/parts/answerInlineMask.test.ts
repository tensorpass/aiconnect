// The asterisks that mask a card or an account number in an answer: they are text, and the bold and italic words
// around them keep their marks.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inlineRuns } from './answerInline.ts';
import type { InlineRun } from './answerInline.ts';

const plain = (text: string): InlineRun => ({ kind: 'text', text });
const strong = (...runs: InlineRun[]): InlineRun => ({ kind: 'strong', runs });

test('the asterisks that mask a card number are text', () => {
  const lines = [
    'You moved 50 euros from **** 4242 to **** 1111 today.',
    'Card **** **** **** 4242.',
    'From ****4242 to ****1111',
    '**** 4242 and **** 1111',
    'Checking (**** 4242) to Savings (**** 1111)',
    'From "**** 4242" to "**** 1111"',
    "From '**** 4242' to '**** 1111'",
    'From \u201c**** 4242\u201d to \u201c**** 1111\u201d',
    'Cards ("**** 4242", "**** 1111")',
    '[**** 4242] to [**** 1111]',
    'acct#****4242 and acct#****1111',
    'Visa-****4242 and Visa-****1111',
    '4111-****-****-1111 and 5500-****-****-0004',
  ];
  for (const line of lines) {
    assert.deepEqual(inlineRuns(line), [plain(line)], line);
  }
});

test('bold, italic and code words around a masked number are drawn as they are', () => {
  assert.deepEqual(inlineRuns('**From **** 4242 to **** 1111** today'), [
    strong(plain('From **** 4242 to **** 1111')), plain(' today'),
  ]);
  assert.deepEqual(inlineRuns('**From** **** 4242 *to* **** 1111, `**** 7`'), [
    strong(plain('From')), plain(' **** 4242 '), { kind: 'em', runs: [plain('to')] }, plain(' **** 1111, '),
    { kind: 'code', text: '**** 7' },
  ]);
});

test('four asterisks right after a word close its bold words and open the next ones', () => {
  assert.deepEqual(inlineRuns('**Price****Stock**'), [strong(plain('Price')), strong(plain('Stock'))]);
  assert.deepEqual(inlineRuns('**"Price"****Stock**'), [strong(plain('"Price"')), strong(plain('Stock'))]);
  assert.deepEqual(inlineRuns('**\u201ePreis\u201c****Stock**'), [
    strong(plain('\u201ePreis\u201c')), strong(plain('Stock')),
  ]);
  assert.deepEqual(inlineRuns('**Total:****$40**'), [strong(plain('Total:')), strong(plain('$40'))]);
  assert.deepEqual(inlineRuns('**Pre-****order**'), [strong(plain('Pre-')), strong(plain('order'))]);
});
