import assert from 'node:assert/strict';
import { test } from 'node:test';
import { untilStopped } from './untilStopped.ts';

test('without a signal the work result and failure pass through', async () => {
  assert.equal(await untilStopped(Promise.resolve('done'), undefined), 'done');
  await assert.rejects(untilStopped(Promise.reject(new Error('down')), undefined), /down/);
});

test('a signal stopped before the work began rejects with its reason at once', async () => {
  const controller = new AbortController();
  const reason = new Error('visitor stopped');
  controller.abort(reason);
  let settle: (value: string) => void = () => {};
  const work = new Promise<string>((resolve) => {
    settle = resolve;
  });
  await assert.rejects(untilStopped(work, controller.signal), reason);
  settle('late');
});

test('stopping while the work runs rejects with the reason and drops the late result', async () => {
  const controller = new AbortController();
  const reason = new Error('visitor stopped');
  let settle: (value: string) => void = () => {};
  const work = new Promise<string>((resolve) => {
    settle = resolve;
  });
  const waiting = untilStopped(work, controller.signal);
  controller.abort(reason);
  await assert.rejects(waiting, reason);
  settle('late');
});

test('work that finishes before any stop keeps its result', async () => {
  const controller = new AbortController();
  assert.equal(await untilStopped(Promise.resolve('done'), controller.signal), 'done');
  controller.abort(new Error('too late'));
});
