// Use TensorPass in Chrome on Android after the visitor tapped Block on Chrome's prompt to access apps on the
// device: the client reads the answer, keeps the visitor on the page while it is Block, and hands the page over
// once the site is allowed again. A computer's browser is not asked.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AiConnect } from './client.ts';

const PAGE = 'https://shop.example/books';
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 '
  + 'Mobile Safari/537.36';
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/158.0.0.0 Safari/537.36';

class PlayedStatus extends EventTarget {
  state = 'denied';

  change(state: string): void {
    this.state = state;
    this.dispatchEvent(new Event('change'));
  }
}

const status = new PlayedStatus();
const asked: string[] = [];
const assigned: string[] = [];
const navigator = {
  userAgent: ANDROID_CHROME,
  permissions: { query: async ({ name }: { name: string }) => (asked.push(name), status) },
};

// A secure page of the site in the browser of `navigator`, whose navigations the test records.
function page(): void {
  const stored = new Map<string, string>();
  const storage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  };
  const location = { href: PAGE, origin: new URL(PAGE).origin, assign: (url: string) => assigned.push(url) };
  const values = {
    window: Object.assign(new EventTarget(), {
      localStorage: storage, sessionStorage: storage, crypto: globalThis.crypto, location, navigator,
      document: new EventTarget(),
    }),
    location,
    localStorage: storage,
    navigator,
  };
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
}

test('after Block the step learns it, Use TensorPass stays on the page, and Allow lets it hand over', async () => {
  page();
  const client = new AiConnect();
  assert.equal(client.localAccess, 'unknown');
  const heard: string[] = [];
  const stop = client.onLocalAccessChange(() => heard.push(client.localAccess));
  await client.handOverToApp();
  assert.deepEqual(heard, ['denied']);
  assert.deepEqual(assigned, []);
  status.change('granted');
  assert.deepEqual(heard, ['denied', 'granted']);
  await client.handOverToApp();
  assert.equal(assigned.length, 1);
  assert.match(assigned[0], /^intent:\/\/tensorpass\.app\/open\?/);
  assert.deepEqual(asked, ['loopback-network']);
  stop();
});

test('a computer\'s browser does not read the permission', () => {
  navigator.userAgent = MAC_CHROME;
  page();
  const client = new AiConnect();
  const heard: string[] = [];
  client.onLocalAccessChange(() => heard.push(client.localAccess));
  assert.deepEqual(heard, []);
  assert.deepEqual(asked, ['loopback-network']);
});
