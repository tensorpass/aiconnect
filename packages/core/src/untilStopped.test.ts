// Tests of untilStopped: the wait ends with the work's result or with the stop, whichever comes first, and leaves
// nothing behind on a signal that one run shares across many calls.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { untilStopped } from './untilStopped.ts';

// A signal that counts the abort listeners it holds, so a test sees one left behind.
function countingSignal(): { controller: AbortController; listeners: () => number } {
  const controller = new AbortController();
  let count = 0;
  const { signal } = controller;
  const add = signal.addEventListener.bind(signal);
  const remove = signal.removeEventListener.bind(signal);
  signal.addEventListener = (...args: Parameters<AbortSignal['addEventListener']>) => {
    count += 1;
    add(...args);
  };
  signal.removeEventListener = (...args: Parameters<AbortSignal['removeEventListener']>) => {
    count -= 1;
    remove(...args);
  };
  return { controller, listeners: () => count };
}

test('gives back the work itself when there is no signal', () => {
  const work = Promise.resolve('answer');
  assert.equal(untilStopped(work, undefined), work);
});

test('resolves with the result of work that ends before the stop', async () => {
  const { controller } = countingSignal();
  assert.equal(await untilStopped(Promise.resolve('answer'), controller.signal), 'answer');
});

test('rejects with the error of work that fails before the stop', async () => {
  const { controller } = countingSignal();
  const failure = new Error('tool failed');
  await assert.rejects(untilStopped(Promise.reject(failure), controller.signal), failure);
});

test('rejects with the reason as soon as the signal aborts, while the work still runs', async () => {
  const { controller } = countingSignal();
  const reason = new Error('stopped by the visitor');
  const waiting = untilStopped(new Promise<string>(() => {}), controller.signal);
  controller.abort(reason);
  await assert.rejects(waiting, reason);
});

test('rejects at once with the reason of a signal stopped before the work began', async () => {
  const { controller, listeners } = countingSignal();
  const reason = new Error('stopped before');
  controller.abort(reason);
  await assert.rejects(untilStopped(new Promise<string>(() => {}), controller.signal), reason);
  assert.equal(listeners(), 0);
});

test('drops the late failure of work whose signal stopped before it began', async () => {
  const { controller } = countingSignal();
  controller.abort(new Error('stopped before'));
  let rejectWork: (error: Error) => void = () => {};
  const work = new Promise<string>((_resolve, reject) => {
    rejectWork = reject;
  });
  const unhandled: unknown[] = [];
  const record = (error: unknown) => unhandled.push(error);
  process.on('unhandledRejection', record);
  try {
    await assert.rejects(untilStopped(work, controller.signal));
    rejectWork(new Error('late failure'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', record);
  }
});

test('takes its abort listener off the signal once the work settles', async () => {
  const { controller, listeners } = countingSignal();
  await untilStopped(Promise.resolve(1), controller.signal);
  await untilStopped(Promise.resolve(2), controller.signal);
  await assert.rejects(untilStopped(Promise.reject(new Error('failed')), controller.signal));
  // The listener comes off in a `finally` that runs after the caller's await resumes.
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(listeners(), 0);
});
