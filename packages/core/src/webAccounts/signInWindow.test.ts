// Tests of cleanAddress: the callback's parameters leave the address bar at once, and keep leaving it
// while a framework's router may still write back the address it read at load, as the landing of
// localConnection/landing.ts drops its fragment again in the same window.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { cleanAddress } from './signInWindow.ts';

const LOADED = 'https://shop.example/chat?state=s1&code=one-time-code';
const CLEAN = 'https://shop.example/chat';

interface Address {
  href: string;
  replaced: string[];
}

// A page address whose history writes go to its href, as a browser's do.
function installAddress(href: string): Address {
  const address: Address = { href, replaced: [] };
  const location = {
    get href() {
      return address.href;
    },
    set href(value: string) {
      address.href = value;
    },
  };
  Object.assign(globalThis, {
    location,
    history: {
      state: null,
      replaceState: (_state: unknown, _title: string, url: unknown) => {
        address.replaced.push(String(url));
        address.href = String(url);
      },
    },
  });
  return address;
}

afterEach(() => {
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { history?: unknown }).history;
});

test('cleanAddress takes the parameters out at once, and again when a router writes the loaded address back',
  (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const address = installAddress(LOADED);
    cleanAddress();
    assert.equal(address.href, CLEAN);
    // Next.js hydrates and writes back the address it read at load (#1329: 157 ms after the load).
    address.href = LOADED;
    t.mock.timers.tick(200);
    assert.equal(address.href, CLEAN);
  });

test('cleanAddress leaves an address with other values alone, and stops watching after its window', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const address = installAddress(LOADED);
  cleanAddress();
  assert.equal(address.href, CLEAN);
  // Parameters a site sets afterwards are the site's own, not the sign in's.
  address.href = 'https://shop.example/chat?state=s2&code=the-sites-own';
  t.mock.timers.tick(1_000);
  assert.equal(address.href, 'https://shop.example/chat?state=s2&code=the-sites-own');
  // Past the window, even the callback's own parameters stay where they were put.
  t.mock.timers.tick(10_000);
  address.href = LOADED;
  t.mock.timers.tick(1_000);
  assert.equal(address.href, LOADED);
});

test('cleanAddress drops only the taken code again when the restored address also holds a site parameter',
  (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const address = installAddress('https://shop.example/chat?code=one-time-code');
    cleanAddress();
    assert.equal(address.href, CLEAN);
    // The router writes the loaded address back, and the site has since set a state of its own.
    address.href = 'https://shop.example/chat?code=one-time-code&state=site-state';
    t.mock.timers.tick(200);
    assert.equal(address.href, 'https://shop.example/chat?state=site-state');
  });

test('cleanAddress drops a restored code whose taken state the site has since changed, and keeps the new state',
  (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const address = installAddress(LOADED);
    cleanAddress();
    assert.equal(address.href, CLEAN);
    // The site sets its own state, then the router restores the original code beside it.
    address.href = 'https://shop.example/chat?state=site-state&code=one-time-code';
    t.mock.timers.tick(200);
    assert.equal(address.href, 'https://shop.example/chat?state=site-state');
  });

test('cleanAddress removes only the matching occurrence when a parameter name appears twice', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const address = installAddress(LOADED);
  cleanAddress();
  assert.equal(address.href, CLEAN);
  // The site added a state of its own, and the router restored the original address whole.
  address.href = 'https://shop.example/chat?state=s1&state=site-state&code=one-time-code';
  t.mock.timers.tick(200);
  assert.equal(address.href, 'https://shop.example/chat?state=site-state');
});

test('cleanAddress on an address without a sign in answer writes it once and watches nothing', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const address = installAddress('https://shop.example/chat?mood=calm');
  cleanAddress();
  t.mock.timers.tick(11_000);
  assert.deepEqual(address.replaced, ['https://shop.example/chat?mood=calm']);
});
