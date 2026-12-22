// A client on a page the browser does not count as a secure context tells the site's developer so in the console,
// once a page load, and a client on any other page says nothing (#983).

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { AiConnect } from './client.ts';
import type { WalletProvider } from './walletProvider.ts';

const GLOBALS = ['window', 'location', 'localStorage', 'aiwallet'];

// The page holds a wallet that never answers, so a client looks for none after the test.
const wallet: WalletProvider = {
  isAIWallet: true,
  onLink: () => () => undefined,
  request: () => new Promise(() => undefined),
};

function openPage(origin: string, isSecureContext: boolean | undefined): void {
  const stored = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  };
  const location = { href: `${origin}/`, origin };
  const window = Object.assign(new EventTarget(), { localStorage, location, isSecureContext });
  for (const [name, value] of Object.entries({ window, location, localStorage, aiwallet: wallet })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
}

afterEach(() => {
  for (const name of GLOBALS) {
    delete (globalThis as Record<string, unknown>)[name];
  }
});

// The module keeps whether the page already warned for the whole test process, so the pages open in this order.
test('a client on a page that is not a secure context warns once, and on any other page writes nothing', (t) => {
  const written: string[] = [];
  t.mock.method(console, 'warn', (message: string) => void written.push(message));
  const insecure = () => written.filter((message) => message.includes('secure context'));

  openPage('https://shop.example', true);
  new AiConnect();
  openPage('http://shop.example', undefined);
  new AiConnect();
  assert.deepEqual(insecure(), []);

  openPage('http://shop.example', false);
  new AiConnect();
  new AiConnect();
  assert.equal(insecure().length, 1);
  assert.match(insecure()[0] ?? '', /https/);
  assert.match(insecure()[0] ?? '', /localhost/);
});
