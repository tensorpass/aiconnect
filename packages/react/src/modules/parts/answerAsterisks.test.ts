// CommonMark 0.31.2 §6.2 emphasis and strong emphasis for runs of asterisks in answerInline.ts: star ratings and
// footnotes (#2041), masked card numbers (#1470), spaced power operators (#1476), closing `**` after a space
// (`**Note: **`), rule-of-3 intraword delimiter runs, links and code spans beside asterisks, and linear reading time
// on 16,000-character lines.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateAnswer } from '@tensorpass/aiconnect';
import { processorTime } from '../../../../core/src/processorTime.testing.ts';
import { inlineRuns } from './answerInline.ts';
import type { InlineRun } from './answerInline.ts';
import { createAnswerReader } from './answerReading.ts';

const plain = (text: string): InlineRun => ({ kind: 'text', text });
const em = (...runs: InlineRun[]): InlineRun => ({ kind: 'em', runs });
const strong = (...runs: InlineRun[]): InlineRun => ({ kind: 'strong', runs });

function shown(runs: InlineRun[]): string {
  return runs.map((run) => {
    switch (run.kind) {
      case 'text':
        return run.text;
      case 'code':
        return `<code>${run.text}</code>`;
      case 'link':
        return `<a href="${run.href}">${shown(run.runs)}</a>`;
      default:
        return `<${run.kind}>${shown(run.runs)}</${run.kind}>`;
    }
  }).join('');
}

test('star ratings and footnote asterisks stay literal text (#2041)', () => {
  const literal = [
    'We have 3*, 4* and 5* hotels in Nice.',
    'Sizes S*, M* and L are sold out.',
    'Standard 10 EUR*, express 15 EUR*. *Excluding VAT.',
    '3*/4* hotels, (3*) and (4*), and a 4*-rated and 5*-rated hotel.',
    '价格 100 元*，200 元*。*不含税。',
  ];
  for (const line of literal) {
    assert.deepEqual(inlineRuns(line), [plain(line)], line);
  }
  assert.deepEqual(inlineRuns('*Note*: 3*, 4* and 5* hotels.'), [
    em(plain('Note')), plain(': 3*, 4* and 5* hotels.'),
  ]);
  assert.deepEqual(inlineRuns('**Standard:** 10 EUR*, express 15 EUR*.'), [
    strong(plain('Standard:')), plain(' 10 EUR*, express 15 EUR*.'),
  ]);
  // Under CommonMark §6.2, each right-flanking footnote `*` closes one `*` of an still-open `**`.
  assert.deepEqual(inlineRuns('**Standard 10 EUR*, express 15 EUR*.**'), [
    em(em(plain('Standard 10 EUR')), plain(', express 15 EUR')), plain('.**'),
  ]);
});

test('masked card and account numbers keep every asterisk as text (#1470)', () => {
  const literal = [
    'You moved 50 euros from **** 4242 to **** 1111 today.',
    'Card **** **** **** 4242.',
    'Cards ****4242 and ****1111 are active.',
    'Ending in 4242**** or 1111****.',
  ];
  for (const line of literal) {
    assert.deepEqual(inlineRuns(line), [plain(line)], line);
  }
});

test('spaced ** power operators and spaces inside ** stay literal text, including **Note: ** (#1476)', () => {
  const literal = [
    'In Python, 2 ** 10 is 1024 and 2 ** 20 is 1048576.',
    'Hypotenuse: c = sqrt(a ** 2 + b ** 2)',
    '** not bold **',
    '**Note: **please check your order.',
    '**Note: **',
  ];
  for (const line of literal) {
    assert.deepEqual(inlineRuns(line), [plain(line)], line);
  }
  assert.deepEqual(inlineRuns('**Note:** please check your order.'), [
    strong(plain('Note:')), plain(' please check your order.'),
  ]);
});

test('CommonMark §6.2 flanking punctuation, intraword emphasis and the multiple-of-3 rule hold', () => {
  assert.equal(shown(inlineRuns('*"Piranesi"* and (**Gilead**)')), '<em>"Piranesi"</em> and (<strong>Gilead</strong>)');
  assert.equal(shown(inlineRuns('😀*calm*😀 and **Note:**')), '😀<em>calm</em>😀 and <strong>Note:</strong>');
  assert.equal(shown(inlineRuns('un*frigging*believable and a**b**c')),
    'un<em>frigging</em>believable and a<strong>b</strong>c');
  // Rule 9 and rule 10: an interior delimiter run whose sum with its partner is a multiple of 3 skips that partner
  // unless both original runs have lengths divisible by 3.
  assert.equal(shown(inlineRuns('**foo*bar***')), '<strong>foo<em>bar</em></strong>');
  assert.equal(shown(inlineRuns('*foo**bar***')), '<em>foo<strong>bar</strong></em>');
  assert.equal(shown(inlineRuns('***foo*bar**')), '<strong><em>foo</em>bar</strong>');
  assert.equal(shown(inlineRuns('***foo**bar*')), '<em><strong>foo</strong>bar</em>');
  assert.equal(shown(inlineRuns(']**"a\\**"((')), ']**"a**"((');
  assert.equal(shown(inlineRuns('***a***b***')), '<strong><em>a</em></strong>b***');
});

test('built-in unspaced and prefix-attached scripts (Chinese, Hebrew and Arabic) keep bold and italic titles', () => {
  assert.equal(shown(inlineRuns('**重点：**内容')), '<strong>重点：</strong>内容');
  assert.equal(shown(inlineRuns('请看*《海底两万里》*这本书')), '请看<em>《海底两万里》</em>这本书');
  assert.equal(shown(inlineRuns('これは**「重要」**です')), 'これは<strong>「重要」</strong>です');
  assert.equal(shown(inlineRuns('제목은*"바다"*입니다')), '제목은<em>"바다"</em>입니다');
  assert.equal(shown(inlineRuns('קראו את ה**"מדריך"** שלנו')), 'קראו את ה<strong>"מדריך"</strong> שלנו');
  assert.equal(shown(inlineRuns('«ليالي» و**«بيرانيزي»** متوفران')), '«ليالي» و<strong>«بيرانيزي»</strong> متوفران');
  assert.deepEqual(inlineRuns('价格 100 元*，200 元*。*不含税。'), [plain('价格 100 元*，200 元*。*不含税。')]);
  assert.deepEqual(inlineRuns('فنادق 3*، 4* و 5*'), [plain('فنادق 3*، 4* و 5*')]);
});

test('links, code spans, escapes and line breaks bind before asterisk runs', () => {
  assert.equal(shown(inlineRuns('*[shop*](https://example.com/a)')), '*<a href="https://example.com/a">shop*</a>');
  assert.equal(shown(inlineRuns('[a *b](https://example.com/a) c*')), '<a href="https://example.com/a">a *b</a> c*');
  assert.deepEqual(inlineRuns('*a\nb*'), [plain('*a\nb*')]);
  assert.deepEqual(inlineRuns('*a*\n*b*'), [em(plain('a')), plain('\n'), em(plain('b'))]);
  assert.equal(shown(inlineRuns('*a\\** and *\\*a*')), '<em>a*</em> and <em>*a</em>');
});

function collectHrefs(runs: InlineRun[]): string[] {
  return runs.flatMap((run) => {
    if (run.kind === 'link') {
      return [run.href, ...collectHrefs(run.runs)];
    }
    return run.kind === 'strong' || run.kind === 'em' ? collectHrefs(run.runs) : [];
  });
}

test('random lines mixing asterisk runs with links and addresses never draw a link the answer guard refuses', () => {
  const pieces = ['[', ']', '(', ')', '](', '![', '<', '>', ' ', '"', '*', '**', '***', '****', '\x60', 'a', '3',
    '/p', 'https://e.example/', 'www.e.example', '.', ',', ':', '\\', '\n'];
  let state = 17;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  for (let index = 0; index < 10_000; index += 1) {
    const line = Array.from({ length: 1 + Math.floor(next() * 14) },
      () => pieces[Math.floor(next() * pieces.length)]).join('');
    const hrefs = collectHrefs(inlineRuns(line));
    if (hrefs.length > 0 && validateAnswer(line, { toolResults: [JSON.stringify(hrefs)] }).ok === false) {
      assert.equal(validateAnswer(line).ok, false, JSON.stringify(line));
    }
  }
});

test('16,000-character lines of repeated asterisk delimiter runs are read in linear time', () => {
  const patterns = [
    '*'.repeat(16_000),
    '3*, '.repeat(4000),
    '**** 4242 '.repeat(1600),
    '2 ** 10 '.repeat(2000),
    '**Note: **'.repeat(1600),
    '*a**b***c '.repeat(1600),
    `${'*'.repeat(8000)}a${'*'.repeat(8000)}`,
    `${'*('.repeat(4000)}a${')*'.repeat(4000)}`,
  ];
  for (const line of patterns) {
    inlineRuns(line);
    const times = Array.from({ length: 11 }, () => processorTime(() => inlineRuns(line))).sort((a, b) => a - b);
    assert.ok(times[5] < 20, `${JSON.stringify(line.slice(0, 12))}: ${times[5].toFixed(2)} ms`);
  }
});

function plainLetters(runs: InlineRun[]): string {
  return runs.map((run) => {
    if (run.kind === 'text' || run.kind === 'code') {
      return run.text;
    }
    return plainLetters(run.runs);
  }).join('');
}

function maxDepth(runs: InlineRun[]): number {
  let deepest = 0;
  for (const run of runs) {
    if (run.kind === 'em' || run.kind === 'strong' || run.kind === 'link') {
      deepest = Math.max(deepest, 1 + maxDepth(run.runs));
    }
  }
  return deepest;
}

test('deeply nested asterisk runs cap tree depth so createAnswerReader keeps the paragraph and inner text', () => {
  const read = createAnswerReader();
  const singleRun = `${'*'.repeat(8000)}a${'*'.repeat(8000)}`;
  const separateRuns = `${'*a '.repeat(4000)}b${' c*'.repeat(4000)}`;
  const punctRuns = `${'*('.repeat(4000)}a${')*'.repeat(4000)}`;
  for (const line of [singleRun, separateRuns, punctRuns]) {
    const blocks = read(line, false, () => true);
    assert.equal(blocks.length, 1);
    assert.equal(blocks[0].kind, 'paragraph');
    const runs = blocks[0].kind === 'paragraph' ? blocks[0].runs : [];
    assert.ok(maxDepth(runs) <= 16);
    assert.ok(plainLetters(runs).includes(line === separateRuns ? 'b' : 'a'));
  }
  const [first] = read(singleRun, false, () => true);
  assert.equal(first.kind === 'paragraph' && plainLetters(first.runs), `${'*'.repeat(7968)}a${'*'.repeat(7968)}`);
});
