// Tests for TaskLifetime in taskSubscription.ts: a task whose ttlMs exceeds the 32-bit signed integer limit of
// setTimeout (2_147_483_647 ms, about 24.8 days) stays alive instead of overflowing setTimeout to 1 ms and expiring
// immediately, while a short ttlMs still expires on time.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TaskLifetime } from './taskSubscription.ts';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const wait = (ms: number) => new Promise<'alive'>((resolve) => setTimeout(() => resolve('alive'), ms));

test('TaskLifetime keeps a task alive when ttlMs exceeds the 32-bit timer limit', async (t) => {
  const stop = new AbortController();
  t.after(() => stop.abort());
  const lifetime = new TaskLifetime({ taskId: 'task-1', status: 'working', ttlMs: THIRTY_DAYS_MS }, stop.signal);
  const outcome = await Promise.race([lifetime.expired, wait(50)]);
  assert.equal(outcome, 'alive');
});

test('TaskLifetime keeps a task alive when refresh extends ttlMs past the 32-bit timer limit', async (t) => {
  const stop = new AbortController();
  t.after(() => stop.abort());
  const lifetime = new TaskLifetime({ taskId: 'task-1', status: 'working', ttlMs: 60_000 }, stop.signal);
  lifetime.refresh({ taskId: 'task-1', status: 'working', ttlMs: THIRTY_DAYS_MS });
  const outcome = await Promise.race([lifetime.expired, wait(50)]);
  assert.equal(outcome, 'alive');
});

test('TaskLifetime still expires when a short ttlMs elapses', async (t) => {
  const stop = new AbortController();
  t.after(() => stop.abort());
  const lifetime = new TaskLifetime({ taskId: 'task-1', status: 'working', ttlMs: 20 }, stop.signal);
  const outcome = await Promise.race([lifetime.expired, wait(250)]);
  assert.equal(outcome, 'expired');
});
