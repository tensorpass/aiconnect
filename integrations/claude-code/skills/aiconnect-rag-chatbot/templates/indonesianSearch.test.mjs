// The search index of the RAG chatbot skill reads an Indonesian word with and without its ending "-nya" ("the" or
// "its"), so a search for "harga" (price) finds a page that writes "harganya" (the price), and the reverse.

import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex, searchIndex } from './siteIndex.mjs';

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
  for (const [word, start] of [['hanya', 'ha'], ['punya', 'pu'], ['tanya', 'ta'], ['Kenya', 'Ke']]) {
    assert.ok(!finds(`${start} 2026`, word), `"${word}" does not find "${start}"`);
  }
});

test('two different Indonesian words stay apart', () => {
  assert.ok(!finds('Harganya Rp150.000', 'ongkir'));
});

// The addresses a search returns, the best first, from pages given as an address and a text.
function search(pages, query) {
  const index = buildIndex(Object.entries(pages).map(([url, text]) => ({ url, title: '', text })));
  return searchIndex(index, query).map((hit) => hit.url);
}

test('a common word ending in "-nya" does not push out the word that matters', () => {
  const coffees = Array.from({ length: 34 }, (_, number) => [`/kopi-${number}`, `Kopi nomor ${number} dari Jawa.`]);
  const found = search({
    '/garansi': 'Garansi mesin berlaku satu tahun.',
    '/jam': 'Biasanya toko buka jam 9.',
    '/libur': 'Biasanya kami libur hari Minggu.',
    '/kirim': 'Biasanya paket tiba besok.',
    '/bayar': 'Biasanya pelanggan bayar tunai.',
    '/stok': 'Biasanya stok datang hari Senin.',
    ...Object.fromEntries(coffees),
  }, 'garansi biasanya');
  assert.equal(found[0], '/garansi');
});

test('the page that writes the word as the query does comes first', () => {
  const found = search({
    '/roma': 'Roma mağazamız hafta içi her gün açıktır, pazar günleri ise kapalıdır ve randevu gerekir.',
    '/kargo': 'Romanya kargo 5 gün.',
    '/iade': 'Romanya iade ücretsiz.',
    '/vergi': 'Romanya vergi dahil.',
    '/bayi': 'Romanya bayi listesi.',
    '/destek': 'Romanya destek hattı.',
  }, 'roma');
  assert.equal(found[0], '/roma');
});
