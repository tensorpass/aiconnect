// Tests that SessionStore rejects stored or handed-over sessions whose JWK is null or an array.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPageKeys, randomBytes, SECRET_BYTES, SESSION_BYTES, toBase64url } from './frameCipher.ts';
import { SessionStore } from './localSession.ts';

function memoryStorage(): Storage {
  const entries = new Map<string, string>();
  return {
    get length() {
      return entries.size;
    },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => {
      entries.delete(key);
    },
    setItem: (key, value) => {
      entries.set(key, value);
    },
  };
}

test('SessionStore.adopt rejects a handed-over session whose jwk is null or an array', async () => {
  const idBytes = randomBytes(SESSION_BYTES);
  const id = toBase64url(idBytes);
  const { keys } = await createPageKeys();
  const key = toBase64url(keys.publicKey);
  const now = 1_700_000_000_000;
  const landing = { session: id, code: randomBytes(SECRET_BYTES) };

  for (const badJwk of [null, []]) {
    const storage = memoryStorage();
    const siteStorage = memoryStorage();
    siteStorage.setItem(
      'tensorpass.localConnection.handed',
      JSON.stringify({ [id]: { id, key, jwk: badJwk, alive: now } }),
    );
    const store = new SessionStore(storage, siteStorage);
    assert.equal(store.adopt(landing, now), false);
    assert.equal(storage.getItem('tensorpass.localConnection'), null);
  }
});
