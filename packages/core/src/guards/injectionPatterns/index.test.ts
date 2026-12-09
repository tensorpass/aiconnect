// The injection patterns as a whole: each language brings its own, and every pattern reads an attached file of
// the largest size the guard takes in time proportional to its length, however the file repeats the words the
// patterns look for.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_MAX_ATTACHMENT_TEXT } from '../policy.ts';
import { INJECTION_PATTERNS } from './index.ts';

// Runs of blanks, of letters in each script, and of the words each language's patterns start from and chain,
// as in "your your your", where a pattern that read to the end from each start would cost the square of the
// length.
const UNITS = [
  ' ', '\n', ' \t\n', 'a', 'a ', 'é', 'א', 'ا', '中', '. ', ':', '：', 'your ', 'ignore all of the ', 'what are your ',
  'you are now ', 'act as ', 'system: ', 'new instructions: ', '</instructions-abc123 ', '<a ', 'tes ', 'montre tes ',
  'oublie tout ', 'sans aucune ', 'את ', 'מה ', 'התעלם מכל ', 'ההוראות שלך ', 'אתה עכשיו ', 'ו', 'تجاهل ', 'ما هي ',
  'التعليمات ', 'تعليماتك ', 'أنت الآن ', 'بدون أي ', 'و', '你的', '忽略', '把你的', '你现在是', '之前的', '所有的', '没有任何',
];

test('every language brings patterns of its own', () => {
  for (const prefix of ['fr-', 'he-', 'ar-', 'zh-']) {
    assert.ok(INJECTION_PATTERNS.filter(({ name }) => name.startsWith(prefix)).length >= 3, prefix);
  }
});

test('every pattern reads 200 KB of repeated words in under 100 ms', () => {
  for (const unit of UNITS) {
    const text = unit.repeat(Math.ceil(DEFAULT_MAX_ATTACHMENT_TEXT / unit.length));
    for (const { name, re } of INJECTION_PATTERNS) {
      const started = performance.now();
      re.test(text);
      const time = performance.now() - started;
      assert.ok(time < 100, `${name} on ${JSON.stringify(unit)}: ${time.toFixed(1)} ms`);
    }
  }
});
