// The visitor can ask the wallet again while it has not answered the first connect (#994). A refusal of one request
// must not hide that the other is still open, or undo the connection the other one made.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { AiConnect } from './client.ts';
import type { WalletLink } from './types.ts';
import type { WalletProvider } from './walletProvider.ts';

const GLOBALS = ['window', 'location', 'localStorage', 'aiwallet'];
const CLAUDE: WalletLink = { connected: true, providerName: 'Claude', model: 'claude-test' };

type Request = { approve: () => void; refuse: () => void };

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// A client that asked a wallet to connect twice, with both requests still open.
async function connectedTwice() {
  const localStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  const requests: Request[] = [];
  const wallet: WalletProvider = {
    isAIWallet: true,
    host: 'extension',
    onLink: () => () => undefined,
    request: (method) => method === 'connect'
      ? new Promise((resolve, reject) => requests.push({
        approve: () => resolve(CLAUDE), refuse: () => reject(new Error('refused')),
      }))
      : Promise.resolve({ connected: false }),
  };
  const values = {
    window: Object.assign(new EventTarget(), { localStorage }),
    location: { href: 'https://shop.example/', origin: 'https://shop.example' },
    localStorage,
    aiwallet: wallet,
  };
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  const client = new AiConnect();
  client.subscribe(() => undefined);
  await tick();
  void client.connect();
  void client.connect();
  await tick();
  assert.equal(requests.length, 2);
  const settle = async (request: Request['approve']) => {
    request();
    await tick();
    return client.state.status;
  };
  return { client, requests, settle };
}

afterEach(() => {
  for (const name of GLOBALS) {
    delete (globalThis as Record<string, unknown>)[name];
  }
});

test('a refusal while another connect is open leaves the page connecting', async () => {
  const { requests: [first, second], settle } = await connectedTwice();
  assert.equal(await settle(second.refuse), 'connecting');
  assert.equal(await settle(first.approve), 'connected');
});

test('a refusal after another connect succeeded leaves the site connected', async () => {
  const { requests: [first, second], settle } = await connectedTwice();
  assert.equal(await settle(second.approve), 'connected');
  assert.equal(await settle(first.refuse), 'connected');
});

test('when every connect is refused, the last refusal is shown', async () => {
  const { requests: [first, second], settle } = await connectedTwice();
  assert.equal(await settle(first.refuse), 'connecting');
  assert.equal(await settle(second.refuse), 'error');
});

test('once every request is answered, a new refusal is shown again', async () => {
  const { client, requests, settle } = await connectedTwice();
  const [first, second] = requests;
  await settle(first.refuse);
  await settle(second.refuse);
  void client.connect();
  await tick();
  assert.equal(client.state.status, 'connecting');
  assert.equal(await settle(requests[2].refuse), 'error');
});
