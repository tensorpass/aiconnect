// End-to-end AiConnect lifecycle tests for `accountContinuity` (#624): wallet link updates with and
// without continuity handles, source switching, web account changes, and privacy invariants.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { AiConnect } from './client.ts';
import type { ConnectionState } from './connectionState.ts';
import type { WalletLink } from './types.ts';
import type { WalletProvider } from './walletProvider.ts';
import { WEB_ACCOUNT_KEY } from './webAccounts/webAccountStore.ts';

const GLOBALS = ['window', 'location', 'localStorage', 'aiwallet'];
const originalAddEventListener = globalThis.addEventListener;

function setupPage(stored: Map<string, string>, initialLink?: WalletLink) {
  const localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  };
  const win = Object.assign(new EventTarget(), { localStorage });
  const listeners: ((link: WalletLink) => void)[] = [];
  if (initialLink) {
    const wallet: WalletProvider = {
      isAIWallet: true,
      host: 'extension',
      onLink: (listener) => {
        listeners.push(listener);
        return () => undefined;
      },
      request: (method) => Promise.resolve(method === 'status' || method === 'connect' ? initialLink : {}),
    };
    Object.defineProperty(globalThis, 'aiwallet', { value: wallet, configurable: true, writable: true });
  }
  const values = {
    window: win,
    location: { href: 'https://shop.example/', origin: 'https://shop.example' },
    localStorage,
    addEventListener: win.addEventListener.bind(win),
  };
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  return {
    notifyWallet: (link: WalletLink) => listeners.forEach((listener) => listener(link)),
    fireStorage: (key: string | null) => win.dispatchEvent(Object.assign(new Event('storage'), { key })),
  };
}

afterEach(() => {
  for (const name of GLOBALS) {
    delete (globalThis as Record<string, unknown>)[name];
  }
  Object.defineProperty(globalThis, 'addEventListener', {
    value: originalAddEventListener, configurable: true, writable: true,
  });
});

function settled(client: AiConnect): Promise<ConnectionState> {
  return new Promise((resolve) => {
    const unsubscribe = client.subscribe((state) => {
      if (state.status !== 'checking') {
        unsubscribe();
        resolve(state);
      }
    });
  });
}

test('wallet link replacement without continuityId produces unknown despite matching provider and model', async () => {
  const link: WalletLink = { connected: true, providerName: 'Example', model: 'one' };
  const { notifyWallet } = setupPage(new Map(), link);
  const client = new AiConnect();
  const initial = await settled(client);
  assert.equal(initial.status, 'connected');
  assert.equal(initial.accountContinuity, 'unknown');

  notifyWallet({ ...link });
  assert.equal(client.state.status, 'connected');
  assert.notEqual(initial.session, client.state.session);
  assert.equal(client.state.accountContinuity, 'unknown');
});

test('wallet continuityId tracks same and different across link updates and resets on disconnect', async () => {
  const { notifyWallet } = setupPage(new Map(), {
    connected: true, providerName: 'Claude', model: 'claude-sonnet', continuityId: 'opaque-1',
  });
  const client = new AiConnect();
  const first = await settled(client);
  assert.equal(first.status === 'connected' && first.accountContinuity, 'unknown');
  assert.equal('continuityId' in first, false);

  notifyWallet({ connected: true, providerName: 'Claude', model: 'claude-opus', continuityId: 'opaque-1' });
  assert.equal(client.state.status === 'connected' && client.state.accountContinuity, 'same');

  notifyWallet({ connected: true, providerName: 'ChatGPT', model: 'gpt-5', continuityId: 'opaque-2' });
  assert.equal(client.state.status === 'connected' && client.state.accountContinuity, 'different');

  notifyWallet({ connected: false });
  assert.equal(client.state.status, 'disconnected');

  notifyWallet({ connected: true, providerName: 'ChatGPT', model: 'gpt-5', continuityId: 'opaque-2' });
  assert.equal(client.state.status === 'connected' && client.state.accountContinuity, 'unknown');
});

test('switching between wallet and web account reports different while background web sign-in keeps wallet same',
  async (t) => {
    t.mock.method(globalThis, 'fetch', async () => Response.json({
      data: { architecture: { input_modalities: ['text'] } },
    }));
    const stored = new Map<string, string>();
    const { fireStorage } = setupPage(stored, { connected: true, providerName: 'Claude', model: 'claude-sonnet' });
    const client = new AiConnect();
    await settled(client);

    stored.set(WEB_ACCOUNT_KEY, JSON.stringify({ account: 'openrouter', key: 'sk-or-1' }));
    fireStorage(WEB_ACCOUNT_KEY);
    assert.equal(client.state.status, 'connected');
    assert.equal(client.state.otherSource, 'openrouter');
    assert.equal(client.state.accountContinuity, 'same');

    client.answerWith('web');
    assert.equal(client.state.status, 'connected');
    assert.equal(client.state.account, 'openrouter');
    assert.equal(client.state.accountContinuity, 'different');

    client.answerWith('wallet');
    assert.equal(client.state.status, 'connected');
    assert.equal(client.state.account, undefined);
    assert.equal(client.state.accountContinuity, 'different');
  });

test('OpenRouter reads resolution is same, cross-tab key change is different, and no key leaks to state', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    data: { architecture: { input_modalities: ['text', 'image'] } },
  }));
  const secretKey = 'sk-or-secret-value';
  const stored = new Map([[WEB_ACCOUNT_KEY, JSON.stringify({ account: 'openrouter', key: secretKey })]]);
  const { fireStorage } = setupPage(stored);
  const events: ConnectionState[] = [];
  const client = new AiConnect({ openRouterModel: 'vendor/model' });
  client.subscribe((state) => events.push(state));

  const finalState = await client.settledState();
  assert.equal(finalState.status, 'connected');
  assert.equal(finalState.accountContinuity, 'same');
  assert.equal(events.some((s) => s.status === 'connected' && s.accountContinuity === 'unknown'), true);
  assert.equal(JSON.stringify(finalState).includes(secretKey), false);

  stored.set(WEB_ACCOUNT_KEY, JSON.stringify({ account: 'openrouter', key: 'sk-or-another-account' }));
  fireStorage(WEB_ACCOUNT_KEY);
  assert.equal(client.state.status === 'connected' && client.state.accountContinuity, 'different');
});

test('TensorPass external refreshToken change reports unknown then same on subsequent updates', async () => {
  const stored = new Map([[
    WEB_ACCOUNT_KEY,
    JSON.stringify({
      account: 'tensorpass', accessToken: 'at-1', refreshToken: 'rt-1', expiresAt: Date.now() + 60_000,
    }),
  ]]);
  const { fireStorage } = setupPage(stored);
  const client = new AiConnect({ siteKey: 'tpk_site' });
  await settled(client);
  assert.equal(client.state.status === 'connected' && client.state.accountContinuity, 'unknown');

  stored.set(
    WEB_ACCOUNT_KEY,
    JSON.stringify({
      account: 'tensorpass', accessToken: 'at-2', refreshToken: 'rt-2', expiresAt: Date.now() + 60_000,
    }),
  );
  fireStorage(WEB_ACCOUNT_KEY);
  assert.equal(client.state.status === 'connected' && client.state.accountContinuity, 'unknown');

  fireStorage(WEB_ACCOUNT_KEY);
  assert.equal(client.state.status === 'connected' && client.state.accountContinuity, 'same');
});
