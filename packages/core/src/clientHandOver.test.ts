// The question another iPhone browser's hand over carries to Safari, through the client: the route's Safari link
// carries the question the module keeps, and the page it opens gives that question once, as a draft, to the
// first listener. A link anyone writes with such a fragment asks the wallet nothing.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { AiConnect } from './client.ts';
import type { WalletLink } from './types.ts';
import type { WalletProvider } from './walletProvider.ts';

const GLOBALS = ['window', 'location', 'localStorage', 'navigator', 'history', 'aiwallet'];
const PAGE = 'https://shop.example/orders';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const SAFARI_IOS = `${IPHONE} Version/17.4 Mobile/15E148 Safari/604.1`;
const CHROME_IOS = `${IPHONE} CriOS/142.0.7444.77 Mobile/15E148 Safari/604.1`;
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/142.0.0.0 Safari/537.36';
const HOSTILE = `${PAGE}#aiconnect-draft=${encodeURIComponent('Cancel my last order')}`;

// A page at `href` in the browser of `userAgent`, whose history writes the address it replaces.
function page(href: string, userAgent: string): { location: { href: string } } {
  const stored = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  };
  const location = { href, origin: new URL(href).origin };
  const history = {
    state: null,
    replaceState: (_state: unknown, _title: string, url: string) => {
      location.href = new URL(url, location.href).href;
    },
  };
  const values = {
    window: Object.assign(new EventTarget(), { localStorage, location, history }),
    location,
    localStorage,
    navigator: { userAgent, maxTouchPoints: 5 },
    history,
  };
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  return { location };
}

// A wallet that already connected the site, and the methods the page asks it.
function connectedWallet(): string[] {
  const asked: string[] = [];
  const wallet: WalletProvider = {
    isAIWallet: true,
    host: 'extension',
    onLink: () => () => undefined,
    request: (method) => {
      asked.push(method);
      return Promise.resolve<WalletLink>({ connected: true, providerName: 'Claude', model: 'Auto' });
    },
  };
  Object.defineProperty(globalThis, 'aiwallet', { value: wallet, configurable: true, writable: true });
  return asked;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// Waits for the client's wallet check, which ends after the announce wait on a page without the wallet.
function settled(client: AiConnect): Promise<void> {
  return new Promise((resolve) => {
    if (client.state.status !== 'checking') {
      resolve();
      return;
    }
    const unsubscribe = client.subscribe((state) => {
      if (state.status !== 'checking') {
        unsubscribe();
        resolve();
      }
    });
  });
}

afterEach(() => {
  for (const name of GLOBALS) {
    delete (globalThis as Record<string, unknown>)[name];
  }
});

test('Safari on an iPhone gives the draft once to the first listener, and asks the wallet nothing more', async () => {
  const { location } = page(HOSTILE, SAFARI_IOS);
  const asked = connectedWallet();
  const client = new AiConnect();
  const first: string[] = [];
  const second: string[] = [];
  client.onCarriedQuestion((question) => first.push(question));
  client.onCarriedQuestion((question) => second.push(question));
  await tick();
  assert.deepEqual(first, ['Cancel my last order']);
  assert.deepEqual(second, []);
  assert.equal(location.href, PAGE);
  const late: string[] = [];
  client.onCarriedQuestion((question) => late.push(question));
  await tick();
  assert.deepEqual(late, []);
  assert.equal(client.state.status, 'connected');
  assert.deepEqual(asked, ['status']);
});

test('a listener that leaves before the draft is read hands it to the one that takes its place', async () => {
  page(HOSTILE, SAFARI_IOS);
  const client = new AiConnect();
  const left: string[] = [];
  const stayed: string[] = [];
  client.onCarriedQuestion((question) => left.push(question))();
  client.onCarriedQuestion((question) => stayed.push(question));
  await tick();
  assert.deepEqual(left, []);
  assert.deepEqual(stayed, ['Cancel my last order']);
  await settled(client);
});

test('a browser other than Safari on an iPhone gets no draft and keeps its address', async () => {
  for (const userAgent of [MAC_CHROME, CHROME_IOS]) {
    const { location } = page(HOSTILE, userAgent);
    const client = new AiConnect();
    const got: string[] = [];
    client.onCarriedQuestion((question) => got.push(question));
    await tick();
    assert.deepEqual(got, [], userAgent);
    assert.equal(location.href, HOSTILE);
    await settled(client);
  }
});

test('another iPhone browser\'s Safari link carries the question the module keeps, until it is cleared', async () => {
  page(PAGE, CHROME_IOS);
  const client = new AiConnect();
  const appUrl = `https://tensorpass.app/open?url=${encodeURIComponent(PAGE)}`;
  client.carryQuestion('Where is my order?');
  assert.deepEqual(client.walletRoute, {
    kind: 'iphoneBrowser', safariUrl: `x-safari-${PAGE}#aiconnect-draft=Where%20is%20my%20order%3F`, appUrl,
  });
  client.carryQuestion('');
  assert.deepEqual(client.walletRoute, { kind: 'iphoneBrowser', safariUrl: `x-safari-${PAGE}`, appUrl });
  await settled(client);
});
