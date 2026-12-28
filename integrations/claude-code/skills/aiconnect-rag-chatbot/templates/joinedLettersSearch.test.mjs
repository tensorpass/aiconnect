// The search index of the RAG chatbot skill reads "œ", "æ", "ß", "ø", "ł" and "đ" as the letters a visitor
// types in their place. NFKD leaves them whole, so without this "coeur" missed a page that writes "cœur".

import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex, searchIndex } from './siteIndex.mjs';

// Whether a search for `query` finds a page that holds only `text`.
function finds(text, query) {
  const index = buildIndex([{ url: '/page', title: '', text }], '2026-01-01T00:00:00.000Z');
  return searchIndex(index, query).length === 1;
}

const SPELLINGS = [
  ['cœur', 'Cœur', 'CŒUR', 'coeur'],
  ['œuvre', 'Œuvre', 'oeuvre'],
  ['curriculæ', 'CURRICULÆ', 'curriculae'],
  ['Straße', 'STRAẞE', 'strasse'],
  ['smørrebrød', 'Smørrebrød', 'smorrebrod'],
  ['złoty', 'Złoty', 'zloty'],
  ['Đặng', 'đặng', 'dang'],
];

test('a word with a letter that has no accent to remove finds its page in either spelling', () => {
  for (const forms of SPELLINGS) {
    for (const written of forms) {
      for (const query of forms) {
        assert.ok(finds(`${written} 2026`, query), `the page says ${written}, the visitor asks ${query}`);
      }
    }
  }
});

test('two different words stay apart', () => {
  assert.ok(!finds('Cœur de métier', 'cour'));
});
