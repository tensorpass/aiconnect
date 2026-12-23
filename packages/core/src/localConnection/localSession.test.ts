// The tab's session in its storage and the sessions a hand over leaves in the site's: what the store takes back as
// a session of its own, and what it refuses when the stored JSON holds something the app never wrote.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPageKeys, randomBytes, SECRET_BYTES, SESSION_BYTES, toBase64url } from './frameCipher.ts';
import { SessionStore } from './localSession.ts';

const STORAGE_KEY = 'tensorpass.localConnection';
const HANDED_KEY = 'tensorpass.localConnection.handed';

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, value),
  };
}

// A session as the app writes one into storage.
async function validSession(): Promise<Record<string, unknown>> {
  const { keys, privateJwk } = await createPageKeys();
  return {
    id: toBase64url(randomBytes(SESSION_BYTES)), key: toBase64url(keys.publicKey), jwk: privateJwk, alive: 1_000,
  };
}

function landingOn(session: unknown): { session: string; code: Uint8Array<ArrayBuffer> } {
  return { session: session as string, code: randomBytes(SECRET_BYTES) };
}

test('a stored session whose jwk is null is no session, and the tab forgets it', async () => {
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify({ ...(await validSession()), jwk: null }));
  assert.equal(await new SessionStore(storage, null).load(), null);
  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test('a stored session whose jwk is an array is no session either', async () => {
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify({ ...(await validSession()), jwk: [] }));
  assert.equal(await new SessionStore(storage, null).load(), null);
  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test('a hand over whose jwk is null is not taken into the tab', async () => {
  const storage = memoryStorage();
  const siteStorage = memoryStorage();
  const handed = { ...(await validSession()), jwk: null };
  siteStorage.setItem(HANDED_KEY, JSON.stringify({ [handed.id as string]: handed }));
  assert.equal(new SessionStore(storage, siteStorage).adopt(landingOn(handed.id), 2_000), false);
  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test('a hand over whose jwk is an array is not taken into the tab', async () => {
  const storage = memoryStorage();
  const siteStorage = memoryStorage();
  const handed = { ...(await validSession()), jwk: [] };
  siteStorage.setItem(HANDED_KEY, JSON.stringify({ [handed.id as string]: handed }));
  assert.equal(new SessionStore(storage, siteStorage).adopt(landingOn(handed.id), 2_000), false);
  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test('the session a hand over left is taken into the tab, with the landing\'s code', async () => {
  const storage = memoryStorage();
  const siteStorage = memoryStorage();
  const handed = await validSession();
  siteStorage.setItem(HANDED_KEY, JSON.stringify({ [handed.id as string]: handed }));
  assert.equal(new SessionStore(storage, siteStorage).adopt(landingOn(handed.id), 2_000), true);
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}').id, handed.id);
});

test('a session the tab made comes back from its storage', async () => {
  const store = new SessionStore(memoryStorage(), memoryStorage());
  const made = await store.create(1_000);
  const loaded = await store.load();
  assert.equal(loaded?.id, made.id);
  assert.equal(loaded?.publicKey, made.publicKey);
});
