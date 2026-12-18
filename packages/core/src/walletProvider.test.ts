import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findWallet, presentWallet, walletHostOf } from './walletProvider.ts';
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

function setGlobal(name: string, value: unknown): () => void {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
  return () => {
    if (previous) {
      Object.defineProperty(globalThis, name, previous);
    } else {
      Reflect.deleteProperty(globalThis, name);
    }
  };
}

test('findWallet returns a wallet that is already present without waiting', async (context) => {
  const existing = wallet();
  const restore = setGlobal('aiwallet', existing);
  context.after(restore);

  assert.equal(presentWallet(), existing);
  assert.equal(await findWallet(), existing);
});

test('findWallet returns a wallet announced after the page requests it', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });

  const page = new EventTarget();
  const restoreWindow = setGlobal('window', page);
  const restoreWallet = setGlobal('aiwallet', undefined);
  context.after(() => {
    restoreWindow();
    restoreWallet();
  });

  const announced = wallet();
  let requested = false;

  page.addEventListener('aiwallet:request', () => {
    requested = true;
  });

  const result = findWallet();
  page.dispatchEvent(new CustomEvent('aiwallet:announce', { detail: announced }));

  assert.equal(requested, true);
  assert.equal(await result, announced);
});

test('findWallet returns null when no wallet announces itself', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });

  const page = new EventTarget();
  const restoreWindow = setGlobal('window', page);
  const restoreWallet = setGlobal('aiwallet', undefined);
  context.after(() => {
    restoreWindow();
    restoreWallet();
  });

  const result = findWallet();
  context.mock.timers.tick(300);

  assert.equal(await result, null);
});
