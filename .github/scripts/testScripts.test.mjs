// `test` and `test:coverage` in package.json run the same test files, and the coverage report is of no use if a
// pattern is in one list and not in the other, or if a coverage flag is missing or comes after the patterns.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { COVERAGE_FLAGS, flagsBeforePatterns, samePatterns, testPatterns } from './testScripts.mjs';

const { scripts } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

test('the coverage script runs the same test patterns as the test script, in the same order', () => {
  assert.ok(typeof scripts.test === 'string', 'the test script is missing');
  assert.ok(typeof scripts['test:coverage'] === 'string', 'the test:coverage script is missing');
  assert.ok(testPatterns(scripts.test).length > 0, 'the test script has no patterns');
  assert.ok(samePatterns(scripts.test, scripts['test:coverage']));
});

test('the coverage script has every coverage flag, each before the patterns, where Node reads them', () => {
  assert.ok(typeof scripts['test:coverage'] === 'string', 'the test:coverage script is missing');
  assert.ok(flagsBeforePatterns(scripts['test:coverage']));
});

test('a quoted flag value is not taken for a pattern', () => {
  assert.deepEqual(testPatterns('node --test --x="a/**" "b/*.ts" "c/*.mjs"'), ['b/*.ts', 'c/*.mjs']);
});

test('a missing, extra, changed or reordered pattern is a mismatch, and equal lists are not', () => {
  const base = 'node --test "a/*.ts" "b/*.ts" "c/*.mjs"';
  assert.ok(samePatterns(base, 'node --test --experimental-test-coverage --y="z/**" "a/*.ts" "b/*.ts" "c/*.mjs"'));
  assert.ok(!samePatterns(base, 'node --test "a/*.ts" "b/*.ts"'));
  assert.ok(!samePatterns(base, 'node --test "a/*.ts" "b/*.ts" "c/*.mjs" "d/*.mjs"'));
  assert.ok(!samePatterns(base, 'node --test "a/*.ts" "b/*.ts" "c/*.test.mjs"'));
  assert.ok(!samePatterns(base, 'node --test "b/*.ts" "a/*.ts" "c/*.mjs"'));
  assert.ok(!samePatterns('node --test', 'node --test'));
});

test('a coverage flag that is missing, comes after the patterns, or has no patterns to come before is refused', () => {
  const flags = COVERAGE_FLAGS.join(' ');
  assert.ok(flagsBeforePatterns(`node --test ${flags} "a/*.ts" "b/*.mjs"`));
  for (const flag of COVERAGE_FLAGS) {
    const without = COVERAGE_FLAGS.filter((other) => other !== flag).join(' ');
    assert.ok(!flagsBeforePatterns(`node --test ${without} "a/*.ts" "b/*.mjs"`), `${flag} missing`);
    assert.ok(!flagsBeforePatterns(`node --test ${without} "a/*.ts" ${flag} "b/*.mjs"`), `${flag} after a pattern`);
  }
  assert.ok(!flagsBeforePatterns('node --test "a/*.ts" "b/*.mjs"'), 'no flags at all');
  assert.ok(!flagsBeforePatterns(`node --test ${flags}`), 'no patterns');
});
