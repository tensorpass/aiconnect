// The search index of the RAG chatbot skill reads an Indonesian word with and without its ending "-nya" ("the" or
// "its"), so a search for "harga" (price) finds a page that writes "harganya" (the price), and the reverse.

import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex, searchIndex, tokenize } from './siteIndex.mjs';

// Whether a search for `query` finds a page that holds only `text`.
function finds(text, query) {
  const index = buildIndex([{ url: '/page', title: '', text }], '2026-01-01T00:00:00.000Z');
  return searchIndex(index, query).length === 1;
}

test('an Indonesian word finds the page that writes it with "-nya", and the reverse', () => {
  // The index drops the final "s" of "akses" and "proses", so it has to do the same once "-nya" is off.
  for (const word of ['harga', 'pegawai', 'isi', 'biaya', 'garansi', 'akses', 'proses']) {
    assert.ok(finds(`Berapa ${word}nya?`, word), `the page says ${word}nya, the search says ${word}`);
    assert.ok(finds(`Daftar ${word} 2026`, `${word}nya`), `the page says ${word}, the search says ${word}nya`);
  }
});

test('a short word that only ends in "nya" stays whole', () => {
  for (const word of ['hanya', 'punya', 'tanya', 'Kenya']) {
    assert.deepEqual(tokenize(word), [word.toLowerCase()]);
  }
});

test('two different Indonesian words stay apart', () => {
  assert.ok(!finds('Harganya Rp150.000', 'ongkir'));
});
