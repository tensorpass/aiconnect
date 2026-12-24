// Unit tests for RequestLiveness (requestLiveness.ts): the first-event wait, the silence window once an event
// arrives, distinguishing a silent socket from a single silent request, restarting windows after a frozen page
// resumes, and stopping one or all tracked requests.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FIRST_EVENT_WAIT_MS, REQUEST_SILENCE_MS, RequestLiveness } from './requestLiveness.ts';

test('a started request expires as quiet after FIRST_EVENT_WAIT_MS when no event arrives', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const expired: Array<{ id: string; quiet: boolean }> = [];
  const liveness = new RequestLiveness((id, quiet) => expired.push({ id, quiet }));

  liveness.start('req-1');
  t.mock.timers.tick(FIRST_EVENT_WAIT_MS - 1);
  assert.deepEqual(expired, []);

  t.mock.timers.tick(1);
  assert.deepEqual(expired, [{ id: 'req-1', quiet: true }]);
});

test('heard switches a request to REQUEST_SILENCE_MS and each later event resets the silence window', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const expired: Array<{ id: string; quiet: boolean }> = [];
  const liveness = new RequestLiveness((id, quiet) => expired.push({ id, quiet }));

  liveness.start('req-1');
  t.mock.timers.tick(FIRST_EVENT_WAIT_MS - 1);
  liveness.heard('req-1');

  t.mock.timers.tick(REQUEST_SILENCE_MS - 1);
  assert.deepEqual(expired, []);

  liveness.heard('req-1');
  t.mock.timers.tick(REQUEST_SILENCE_MS - 1);
  assert.deepEqual(expired, []);

  t.mock.timers.tick(1);
  assert.deepEqual(expired, [{ id: 'req-1', quiet: true }]);
});

test('an event on another request marks a silent request as not quiet, while full silence stays quiet', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const expired: Array<{ id: string; quiet: boolean }> = [];
  const liveness = new RequestLiveness((id, quiet) => expired.push({ id, quiet }));

  liveness.start('req-a');
  liveness.start('req-b');
  t.mock.timers.tick(FIRST_EVENT_WAIT_MS / 2);
  liveness.heard('req-b');

  // req-a expires at FIRST_EVENT_WAIT_MS, while the socket itself delivered an event for req-b.
  t.mock.timers.tick(FIRST_EVENT_WAIT_MS / 2);
  assert.deepEqual(expired, [{ id: 'req-a', quiet: false }]);

  // After req-b goes silent for its full window with no further socket events, it expires as quiet.
  t.mock.timers.tick(REQUEST_SILENCE_MS - FIRST_EVENT_WAIT_MS / 2);
  assert.deepEqual(expired, [
    { id: 'req-a', quiet: false },
    { id: 'req-b', quiet: true },
  ]);
});

test('heard for an untracked id records socket activity without creating a window for that id', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const expired: Array<{ id: string; quiet: boolean }> = [];
  const liveness = new RequestLiveness((id, quiet) => expired.push({ id, quiet }));

  liveness.start('req-1');
  t.mock.timers.tick(1_000);
  liveness.heard('other-id');

  t.mock.timers.tick(FIRST_EVENT_WAIT_MS - 1_000);
  assert.deepEqual(expired, [{ id: 'req-1', quiet: false }]);

  t.mock.timers.tick(REQUEST_SILENCE_MS * 2);
  assert.equal(expired.length, 1);
});

test('restart reopens every active window with its current phase and resets its silence mark', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const expired: Array<{ id: string; quiet: boolean }> = [];
  const liveness = new RequestLiveness((id, quiet) => expired.push({ id, quiet }));

  liveness.start('unheard');
  liveness.start('heard');
  liveness.heard('heard');

  t.mock.timers.tick(FIRST_EVENT_WAIT_MS - 1_000);
  liveness.restart();

  // Neither request expires at the old deadline.
  t.mock.timers.tick(1_000);
  assert.deepEqual(expired, []);

  // The unheard request keeps FIRST_EVENT_WAIT_MS from restart and is quiet because nothing arrived since restart.
  t.mock.timers.tick(FIRST_EVENT_WAIT_MS - 1_000);
  assert.deepEqual(expired, [{ id: 'unheard', quiet: true }]);

  // The heard request keeps REQUEST_SILENCE_MS from restart.
  t.mock.timers.tick(REQUEST_SILENCE_MS - FIRST_EVENT_WAIT_MS - 1);
  assert.deepEqual(expired, [{ id: 'unheard', quiet: true }]);

  t.mock.timers.tick(1);
  assert.deepEqual(expired, [
    { id: 'unheard', quiet: true },
    { id: 'heard', quiet: true },
  ]);
});

test('stop cancels one request without disturbing others, and stopAll clears every remaining window', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const expired: Array<{ id: string; quiet: boolean }> = [];
  const liveness = new RequestLiveness((id, quiet) => expired.push({ id, quiet }));

  liveness.start('req-1');
  liveness.start('req-2');
  liveness.start('req-3');
  liveness.stop('req-2');

  t.mock.timers.tick(FIRST_EVENT_WAIT_MS - 1);
  liveness.stopAll();
  t.mock.timers.tick(REQUEST_SILENCE_MS * 2);
  assert.deepEqual(expired, []);
});

test('calling start again for the same id replaces the earlier timer and resets it to the first-event wait', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const expired: Array<{ id: string; quiet: boolean }> = [];
  const liveness = new RequestLiveness((id, quiet) => expired.push({ id, quiet }));

  liveness.start('req-1');
  liveness.heard('req-1');
  t.mock.timers.tick(5_000);
  liveness.start('req-1');

  t.mock.timers.tick(FIRST_EVENT_WAIT_MS - 1);
  assert.deepEqual(expired, []);

  t.mock.timers.tick(1);
  assert.deepEqual(expired, [{ id: 'req-1', quiet: true }]);

  t.mock.timers.tick(REQUEST_SILENCE_MS);
  assert.equal(expired.length, 1);
});
