import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SIGN_IN_MS, signIn } from './loopbackSignIn.ts';

// The loopback server and the sign-in's timer. A failed sign-in must leave neither of them running.
function loopbackLoad(): { servers: number; timers: number } {
  const names = process.getActiveResourcesInfo();
  return {
    servers: names.filter((name) => name === 'TCPServerWrap').length,
    timers: names.filter((name) => name === 'Timeout').length,
  };
}

const fetchNone = async () => {
  throw new Error('the gateway should not be called');
};

test('an invalid gateway is refused before the loopback server and its timer exist', async () => {
  const before = loopbackLoad();
  const started = Date.now();
  let printed = 0;
  await assert.rejects(signIn({
    gateway: 'not a url',
    fetch: fetchNone,
    print: () => {
      printed += 1;
    },
    openBrowser: () => {
      throw new Error('the browser should not open');
    },
    timeoutMs: SIGN_IN_MS,
  }), { message: 'The gateway is not a URL: not a url.' });
  assert.equal(printed, 0);
  assert.ok(Date.now() - started < 1000, 'the refusal hung');
  assert.deepEqual(loopbackLoad(), before, 'the loopback server or its timer was left running');
});

test('a failure while opening the browser closes the loopback server and its timer', async () => {
  const before = loopbackLoad();
  const started = Date.now();
  await assert.rejects(signIn({
    gateway: 'https://gateway.test',
    fetch: fetchNone,
    print: () => undefined,
    openBrowser: () => {
      throw new Error('The browser did not open.');
    },
    timeoutMs: SIGN_IN_MS,
  }), { message: 'The browser did not open.' });
  assert.ok(Date.now() - started < 1000, 'the failure hung');
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(loopbackLoad(), before, 'the loopback server or its timer was left running');
});
