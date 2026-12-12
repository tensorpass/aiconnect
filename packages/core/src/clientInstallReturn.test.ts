import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { AiConnect } from './client.ts';
import type { ConnectionState } from './connectionState.ts';
import type { WalletProvider } from './walletProvider.ts';

const GLOBALS = ['window', 'document', 'location', 'localStorage', 'navigator', 'aiwallet'];

// A page whose tab can be hidden, as when the visitor opens the wallet's install page beside it.
function page(): { hide(): void; show(): void } {
  let hidden = false;
  const localStorage = {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  };
  const document = new EventTarget();
  Object.defineProperty(document, 'hidden', { get: () => hidden });
  const window = Object.assign(new EventTarget(), { localStorage, document });
  const values = {
    window, document, localStorage,
    location: { href: 'https://shop.example/', origin: 'https://shop.example' },
  };
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  return {
    hide() {
      hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    show() {
      hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

function settled(client: AiConnect): Promise<ConnectionState> {
  if (client.state.status !== 'checking') {
    return Promise.resolve(client.state);
  }
  return new Promise((resolve) => {
    const unsubscribe = client.subscribe((state) => {
      if (state.status !== 'checking') {
        unsubscribe();
        resolve(state);
      }
    });
  });
}

afterEach(() => {
  for (const name of GLOBALS) {
    delete (globalThis as Record<string, unknown>)[name];
  }
});

test('coming back from another tab still offers the install, until the install page was opened', async () => {
  const tab = page();
  const client = new AiConnect();
  assert.deepEqual(await settled(client), { status: 'noWallet' });
  tab.hide();
  tab.show();
  assert.deepEqual(client.state, { status: 'noWallet' });
  client.openedInstall();
  tab.hide();
  tab.show();
  assert.equal(client.state.status === 'noWallet' && client.state.reload, true);
});

test('a wallet that is on the page when the visitor comes back connects, with no reload', async () => {
  const tab = page();
  const client = new AiConnect();
  await settled(client);
  client.openedInstall();
  const wallet: WalletProvider = {
    isAIWallet: true,
    host: 'extension',
    onLink: () => () => undefined,
    request: async () => ({ connected: false }),
  };
  Object.defineProperty(globalThis, 'aiwallet', { value: wallet, configurable: true, writable: true });
  const back = new Promise<ConnectionState>((resolve) => {
    const unsubscribe = client.subscribe((state) => {
      if (state.status === 'disconnected') {
        unsubscribe();
        resolve(state);
      }
    });
  });
  tab.hide();
  tab.show();
  assert.equal((await back).status, 'disconnected');
});

test('Safari keeps its allow step when the visitor comes back from the install page', async () => {
  const tab = page();
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',
      maxTouchPoints: 0,
      platform: 'MacIntel',
    },
    configurable: true,
    writable: true,
  });
  const client = new AiConnect();
  await settled(client);
  assert.equal(client.walletRoute.kind === 'install' && client.walletRoute.browser, 'safari');
  client.openedInstall();
  tab.hide();
  tab.show();
  assert.deepEqual(client.state, { status: 'noWallet' });
});
