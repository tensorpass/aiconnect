// Where a bare address of an answer ends when punctuation outside ASCII follows it with no space, as the brackets of
// Chinese, the quotes of German and the apostrophe before a Turkish suffix do. An address writes such a mark as an
// escape, so one that stands unescaped belongs to the sentence.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inlineRuns } from './answerInline.ts';

const PAGE = 'https://shop.example/returns';

function hrefs(text: string): string[] {
  return inlineRuns(text).flatMap((run) => (run.kind === 'link' ? [run.href] : []));
}

test('a bare address ends before any unescaped punctuation outside ASCII, and the mark stays in the text', () => {
  for (const [before, after] of [
    ['请看退货页面（', '）了解详情。'], ['「', '」をご覧ください。'], ['【', '】'], ['《', '》'],
    ['Siehe „', '“ für Details.'], ['Voir «', '» pour les détails.'], ['See “', '”, then ask.'],
    ['Ayrıntılar ', '’de yazıyor.'], ['See ', '—it lists each step.'], ['See ', '… for more.'],
  ]) {
    const runs = inlineRuns(`${before}${PAGE}${after}`);
    assert.deepEqual(hrefs(`${before}${PAGE}${after}`), [PAGE], `${before}${after}`);
    assert.deepEqual(runs[0], { kind: 'text', text: before });
    assert.deepEqual(runs.at(-1), { kind: 'text', text: after });
  }
});

test('two addresses in one Chinese sentence are two links', () => {
  assert.deepEqual(hrefs(`退货（${PAGE}）和配送（https://shop.example/delivery）。`), [PAGE, 'https://shop.example/delivery']);
});

test('an address keeps its escaped marks, its letters of any script and its own parentheses', () => {
  for (const address of [
    'https://en.wikipedia.org/wiki/Michelson%E2%80%93Morley_experiment', 'https://shop.example/退货/iade-koşulları',
    'https://zh.wikipedia.org/wiki/苹果_(消歧义)', 'https://shop.example/a-b_c.d/~e?x=1&y=2#z', 'https://shop.example/😀',
  ]) {
    assert.deepEqual(hrefs(`（${address}）`), [address]);
  }
});
