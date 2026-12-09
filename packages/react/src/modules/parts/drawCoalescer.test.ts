// The draw coalescer of a streaming answer: many deltas inside one delay make one draw of the newest text.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DrawAfter } from './drawCoalescer.ts';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('draws the newest text once for many pieces', async () => {
  const drawn: string[] = [];
  const coalescer = new DrawAfter((text) => drawn.push(text), 20);
  coalescer.push('a');
  coalescer.push('ab');
  coalescer.push('abc');
  assert.deepEqual(drawn, []);
  await wait(40);
  assert.deepEqual(drawn, ['abc']);
});

test('a cancelled draw never reaches the page', async () => {
  const drawn: string[] = [];
  const coalescer = new DrawAfter((text) => drawn.push(text), 20);
  coalescer.push('half an answer');
  coalescer.cancel();
  await wait(40);
  assert.deepEqual(drawn, []);
});

test('a piece after a draw starts the next delay', async () => {
  const drawn: string[] = [];
  const coalescer = new DrawAfter((text) => drawn.push(text), 20);
  coalescer.push('one');
  await wait(40);
  coalescer.push('one two');
  await wait(40);
  assert.deepEqual(drawn, ['one', 'one two']);
});
