// A first-time visitor creates their AI Wallet while the page waits on connect. The wallet then sends a link
// notice saying the site is not connected yet, because the visitor has not approved it. The connect window must
// stay on "Continue in AI Wallet" until the connect request answers, the visitor declines or the wallet closes.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { AiConnect } from './client.ts';
import type { WalletFailureCode } from './failures.ts';
import { WalletRequestError } from './walletProvider.ts';
import type { WalletLink, WalletProvider, WalletRefusal } from './walletProvider.ts';

const GLOBALS = ['window', 'location', 'localStorage', 'aiwallet'];

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// A page of shop.example with a wallet the visitor just installed: its status says the site is not connected,
// and the connect request stays open until the visitor finishes in the wallet.
type NewWalletPage = {
  tell: (link: WalletLink) => void;
  answerConnect: (link: WalletLink) => void;
  refuseConnect: (error: Error) => void;
};

function pageWithNewWallet(): NewWalletPage {
  const stored = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  };
  const location = { href: 'https://shop.example/', origin: 'https://shop.example' };
  let notice: ((link: WalletLink) => void) | null = null;
  let answerConnect: ((link: WalletLink) => void) | null = null;
  let refuseConnect: ((error: Error) => void) | null = null;
  const wallet: WalletProvider = {
    isAIWallet: true,
    host: 'extension',
    onLink: (listener) => {
      notice = listener;
      return () => void (notice = null);
    },
    request: (method) => {
      if (method === 'status') {
        return Promise.resolve({ connected: false } satisfies WalletLink);
      }
      if (method === 'connect') {
        return new Promise<WalletLink>((resolve, reject) => {
          answerConnect = resolve;
          refuseConnect = reject;
        });
      }
      return Promise.resolve({});
    },
  };
  const values = { window: Object.assign(new EventTarget(), { localStorage, location }), location, localStorage,
    aiwallet: wallet };
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  return {
    tell: (link) => notice?.(link),
    answerConnect: (link) => answerConnect?.(link),
    refuseConnect: (error) => refuseConnect?.(error),
  };
}

afterEach(() => {
  for (const name of GLOBALS) {
    delete (globalThis as Record<string, unknown>)[name];
  }
});

test('a wallet notice that the site is not connected yet leaves the connect window waiting', async () => {
  const wallet = pageWithNewWallet();
  const client = new AiConnect();
  await tick();
  await tick();
  assert.equal(client.state.status, 'disconnected');

  const connecting = client.connect();
  await tick();
  assert.equal(client.state.status, 'connecting');

  // The visitor created the wallet in its window; the site is not approved yet, so the wallet says so.
  wallet.tell({ connected: false });
  await tick();
  assert.equal(client.state.status, 'connecting');

  wallet.answerConnect({ connected: true, providerName: 'AI Wallet' });
  await connecting;
  assert.equal(client.state.status, 'connected');
});

// How AI Wallet ends a connect the visitor declined, or whose window they closed before the end: it refuses the
// request with status 403, the reason and the failure code, and the sentence it shows a site.
const REFUSED: { name: string; reason: WalletRefusal; code: WalletFailureCode; message: string }[] = [
  { name: 'a connect the visitor declines', reason: 'declined', code: 'site_declined',
    message: 'You declined this site in AI Wallet. Connect again to approve it.' },
  { name: 'a connect whose wallet window the visitor closes', reason: 'closed', code: 'wallet_window_closed',
    message: 'The AI Wallet window closed before the end. Connect again to finish.' },
];

for (const { name, reason, code, message } of REFUSED) {
  test(`${name} after the wallet's notice ends the wait with that reason`, async () => {
    const wallet = pageWithNewWallet();
    const client = new AiConnect();
    await tick();
    await tick();

    const connecting = client.connect();
    await tick();
    wallet.tell({ connected: false });
    await tick();
    assert.equal(client.state.status, 'connecting');

    wallet.refuseConnect(new WalletRequestError(message, 403, reason, code));
    await connecting;
    assert.deepEqual(client.state, { status: 'error', message, reason, code });
  });
}
