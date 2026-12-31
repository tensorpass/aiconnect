// The AI picked before the wallet was added: kept once for the page's next load, and the row that leads there.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickedFirst, walletOptions } from './connectOptions.ts';
import { keepPick, takePick } from './keptPick.ts';

const ids = (options: { id: string }[]) => options.map(({ id }) => id);

test('the next page takes the last AI picked once, and a tab without storage keeps none', () => {
  const kept = new Map<string, string>();
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  } as unknown as Storage;
  keepPick('chatgpt', storage);
  keepPick('claude', storage);
  assert.equal(takePick(storage), 'claude');
  assert.equal(takePick(storage), null);
  keepPick('claude', null);
  assert.equal(takePick(null), null);
});

test('the AI picked leads the rows, from More providers too, and an AI with no row changes nothing', () => {
  const rows = walletOptions(['openrouter'], true);
  assert.deepEqual(ids(pickedFirst(rows, 'claude').first), ['claude', 'aiwallet', 'chatgpt', 'openrouter']);
  const gemini = pickedFirst(rows, 'gemini');
  assert.deepEqual(ids(gemini.first), ['gemini', 'aiwallet', 'chatgpt', 'claude', 'openrouter']);
  assert.ok(!ids(gemini.more).includes('gemini'));
  assert.equal(pickedFirst(rows, null), rows);
  assert.equal(pickedFirst(rows, 'unknown'), rows);
  const alone = walletOptions(['openrouter'], false);
  assert.equal(pickedFirst(alone, 'claude'), alone);
});
