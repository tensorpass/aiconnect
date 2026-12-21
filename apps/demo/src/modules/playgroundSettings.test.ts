import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readSettings, settingsSearch } from './playgroundSettings.ts';

test('changing theme keeps the client options on reload and drops unrelated parameters', () => {
  const search = '?module=inline&siteKey=demo&devId=a%2Bb&freeAnswers=false&other=ignore';
  const next = settingsSearch({ ...readSettings(search), theme: 'dark' }, search);
  const params = new URLSearchParams(next);
  assert.equal(params.get('siteKey'), 'demo');
  assert.equal(params.get('devId'), 'a+b');
  assert.equal(params.get('freeAnswers'), 'false');
  assert.equal(params.has('other'), false);
  assert.equal(readSettings(next).theme, 'dark');
});

test('an omitted client option stays absent and the first explicit value survives', () => {
  const search = '?module=inline&siteKey=&siteKey=other';
  const next = new URLSearchParams(settingsSearch(readSettings(search), search));
  assert.deepEqual(next.getAll('siteKey'), ['']);
  assert.equal(next.has('freeAnswers'), false);
  assert.equal(next.has('devId'), false);
});
