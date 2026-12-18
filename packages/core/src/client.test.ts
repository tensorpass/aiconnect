// A whole visit through AiConnect and the wallet: the page finds the wallet, a site already approved connects
// without asking, and a first approval, a decline, a closed window, a connect without a click, a disconnect, a
// later account change and a question sent too early each end as the wallet protocol says. The state a page
// renders names the account and never carries a credential.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { AiConnect } from './client.ts';
import type { ConnectionState } from './connectionState.ts';
import type { WalletFailureCode } from './failures.ts';
import type { WalletLink } from './types.ts';
import { WalletRequestError } from './walletProvider.ts';
import type { WalletProvider, WalletRefusal } from './walletProvider.ts';

const GLOBALS = ['window', 'location', 'localStorage', 'aiwallet'];

interface Asked {
  method: string;
  params: unknown;
}

interface ScriptedWallet {
  asked: Asked[];
  wallet: WalletProvider;
  notify: (link: WalletLink) => void;
}

// A page of shop.example. `wallet` is already on the page when given, and missing when null.
function install(wallet: WalletProvider | null): void {
  const stored = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  };
  const location = { href: 'https://shop.example/', origin: 'https://shop.example' };
  const values: Record<string, unknown> = {
    window: Object.assign(new EventTarget(), { localStorage, location }), location, localStorage,
  };
  if (wallet) {
    values.aiwallet = wallet;
  }
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
}

// A wallet that records each request and answers from `reply`. A thrown error is the wallet's refusal.
function scriptedWallet(reply: (method: string) => unknown): ScriptedWallet {
  const asked: Asked[] = [];
  let notify: (link: WalletLink) => void = () => undefined;
  const wallet: WalletProvider = {
    isAIWallet: true,
    host: 'extension',
    onLink: (listener) => {
      notify = listener;
      return () => undefined;
    },
    request: (method, params) => {
      asked.push({ method, params });
      try {
        return Promise.resolve(reply(method));
      } catch (error) {
        return Promise.reject(error);
      }
    },
  };
  return { asked, wallet, notify: (link) => notify(link) };
}

function refusal(message: string, status: number, code: WalletFailureCode, reason?: WalletRefusal): WalletRequestError {
  return new WalletRequestError(message, status, reason, code);
}

function showsNoCredential(state: ConnectionState): void {
  const text = JSON.stringify(state);
  assert.equal(text.includes('accessToken'), false);
  assert.equal(text.includes('refreshToken'), false);
  assert.equal(text.includes('sk-or'), false);
  assert.equal(text.includes('"key"'), false);
}

afterEach(() => {
  for (const name of GLOBALS) {
    delete (globalThis as Record<string, unknown>)[name];
  }
});

test('the wallet is missing, and a connect still leaves the page without one', async () => {
  install(null);
  const client = new AiConnect();
  assert.equal(client.state.status, 'checking');
  assert.deepEqual(await client.settledState(), { status: 'noWallet' });
  await client.connect();
  assert.equal(client.state.status, 'noWallet');
  assert.equal(client.walletHost, null);
});

test('a site the visitor already approved connects from status, and the state carries no credential', async () => {
  const script = scriptedWallet((method) => {
    assert.equal(method, 'status');
    return { connected: true, providerName: 'ChatGPT', model: 'gpt-5' };
  });
  install(script.wallet);
  const client = new AiConnect();
  const seen: ConnectionState['status'][] = [];
  assert.equal(client.state.status, 'checking');
  client.subscribe((state) => seen.push(state.status));
  const state = await client.settledState();
  assert.deepEqual(seen, ['connected']);
  assert.equal(state.status, 'connected');
  if (state.status === 'connected') {
    assert.equal(state.providerName, 'ChatGPT');
    assert.equal(state.model, 'gpt-5');
    assert.equal(state.account, undefined);
  }
  showsNoCredential(state);
  assert.deepEqual(script.asked.map(({ method }) => method), ['status']);
  assert.equal(client.walletHost, 'extension');
});

test('the visitor approves, and the page goes from connecting to connected', async () => {
  const script = scriptedWallet((method) => (
    method === 'connect'
      ? { connected: true, providerName: 'ChatGPT', model: 'gpt-5' }
      : { connected: false }
  ));
  install(script.wallet);
  const client = new AiConnect();
  assert.equal((await client.settledState()).status, 'disconnected');
  const seen: ConnectionState['status'][] = [];
  client.subscribe((state) => seen.push(state.status));
  await client.connect();
  assert.deepEqual(seen, ['connecting', 'connected']);
  assert.equal(client.state.status, 'connected');
  if (client.state.status === 'connected') {
    assert.equal(client.state.providerName, 'ChatGPT');
  }
  showsNoCredential(client.state);
});

test('a declined approval and a closed window end as those failures', async () => {
  const declined = refusal('The visitor declined this site.', 403, 'site_declined', 'declined');
  const closed = refusal('The visitor closed the window.', 403, 'wallet_window_closed', 'closed');
  for (const error of [declined, closed]) {
    const script = scriptedWallet((method) => {
      if (method === 'connect') {
        throw error;
      }
      return { connected: false };
    });
    install(script.wallet);
    const client = new AiConnect();
    await client.settledState();
    await client.connect();
    assert.deepEqual(client.state, {
      status: 'error', message: error.message, reason: error.reason, code: error.code,
    });
    delete (globalThis as Record<string, unknown>).aiwallet;
  }
});

test('a connect without a click keeps approval_needed and opens no chat', async () => {
  const script = scriptedWallet((method) => {
    if (method === 'connect') {
      throw refusal('Connect needs a click.', 403, 'approval_needed');
    }
    return { connected: false };
  });
  install(script.wallet);
  const client = new AiConnect();
  await client.settledState();
  await client.connect();
  assert.deepEqual(client.state, {
    status: 'error', message: 'Connect needs a click.', code: 'approval_needed',
  });
  assert.deepEqual(script.asked.map(({ method }) => method), ['status', 'connect']);
});

test('disconnect asks the wallet and leaves the site disconnected', async () => {
  const script = scriptedWallet((method) => (
    method === 'status' ? { connected: true, providerName: 'ChatGPT', model: 'gpt-5' } : { connected: false }
  ));
  install(script.wallet);
  const client = new AiConnect();
  assert.equal((await client.settledState()).status, 'connected');
  await client.disconnect();
  assert.equal(client.state.status, 'disconnected');
  assert.deepEqual(script.asked.map(({ method }) => method), ['status', 'disconnect']);
});

test('a later link notice switches the account the page shows', async () => {
  const script = scriptedWallet(() => ({ connected: true, providerName: 'ChatGPT', model: 'gpt-5' }));
  install(script.wallet);
  const client = new AiConnect();
  await client.settledState();
  script.notify({ connected: true, providerName: 'Claude', model: 'Opus' });
  assert.equal(client.state.status, 'connected');
  if (client.state.status === 'connected') {
    assert.equal(client.state.providerName, 'Claude');
    assert.equal(client.state.model, 'Opus');
  }
  showsNoCredential(client.state);
});

test('a question sent before the site is connected fails and asks the wallet nothing more', async () => {
  const script = scriptedWallet(() => ({ connected: false }));
  install(script.wallet);
  const client = new AiConnect();
  assert.equal((await client.settledState()).status, 'disconnected');
  const response = await client.fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    body: JSON.stringify({ model: 'x', messages: [{ role: 'user', content: 'Hi' }] }),
  });
  assert.equal(response.status, 401);
  const body = await response.json() as { error: { code: string; message: string } };
  assert.equal(body.error.code, 'site_not_connected');
  assert.equal(body.error.message, 'AI Wallet is not connected on this site');
  assert.deepEqual(script.asked.map(({ method }) => method), ['status']);
});
