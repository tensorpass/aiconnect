// Tests of againForFirstSeconds: the task runs on the next turn, then every 100 ms for 10 seconds, and no more, or
// until it returns false.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { againForFirstSeconds } from './againForFirstSeconds.ts';

// The mocked clock moves in steps of 100 ms, since a timer set while `tick` runs counts from the end of that tick.
function wait(t: TestContext, ms: number): void {
  for (let waited = 0; waited < ms; waited += 100) {
    t.mock.timers.tick(100);
  }
}

test('the task runs on the next turn, then every 100 ms for the first 10 seconds, and then stops', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let runs = 0;
  againForFirstSeconds(() => {
    runs += 1;
  });
  assert.equal(runs, 0);
  t.mock.timers.tick(0);
  assert.equal(runs, 1);
  wait(t, 1_000);
  assert.equal(runs, 11);
  wait(t, 20_000);
  assert.equal(runs, 101);
});

test('a task that returns false ends the watch', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let runs = 0;
  againForFirstSeconds(() => {
    runs += 1;
    return runs < 3;
  });
  t.mock.timers.tick(0);
  wait(t, 5_000);
  assert.equal(runs, 3);
});
