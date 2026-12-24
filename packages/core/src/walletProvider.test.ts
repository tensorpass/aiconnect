import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { findWallet, walletHostOf } from './walletProvider.ts';
import type { WalletProvider } from './walletProvider.ts';

const wallet = (host?: string): WalletProvider => ({
  isAIWallet: true,
  ...(host ? { host } : {}),
  request: async () => undefined,
  onLink: () => () => undefined,
} as WalletProvider);

test('a wallet says where it runs: an extension, the app\'s own browser or the app over the local connection', () => {
  assert.equal(walletHostOf(wallet('extension')), 'extension');
  assert.equal(walletHostOf(wallet('app')), 'app');
  assert.equal(walletHostOf(wallet('local')), 'local');
});

test('a wallet older than host, or with a host this SDK does not know, runs as an extension', () => {
  assert.equal(walletHostOf(wallet()), 'extension');
  assert.equal(walletHostOf(wallet('desktop')), 'extension');
  assert.equal(walletHostOf(null), null);
});

// A page whose `window` answers the wallet's announce request with each detail in turn, as several scripts could.
function pageAnswering(...details: unknown[]): void {
  const page = new EventTarget();
  page.addEventListener('aiwallet:request', () => {
    for (const detail of details) {
      page.dispatchEvent(new CustomEvent('aiwallet:announce', { detail }));
    }
  });
  Object.defineProperty(globalThis, 'window', { value: page, configurable: true, writable: true });
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).window;
});

test('the wallet that announces itself is found', async () => {
  const announced = wallet();
  pageAnswering(announced);
  assert.equal(await findWallet(), announced);
});

test('an announce that is not a wallet is passed over, and the wallet announced after it is found', async () => {
  const announced = wallet();
  pageAnswering({ hello: 'not a wallet' }, null, undefined, 'text', announced);
  assert.equal(await findWallet(), announced);
});

test('a page where only announces that are not wallets answer has no wallet', async () => {
  pageAnswering({ hello: 'not a wallet' }, { isAIWallet: false });
  assert.equal(await findWallet(), null);
});
