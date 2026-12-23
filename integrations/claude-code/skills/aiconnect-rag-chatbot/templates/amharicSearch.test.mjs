// The search index of the RAG chatbot skill stores the Amharic letters that sound the same as one letter. Amharic
// writes a word such as "world" as "ዓለም" or "አለም", so without this one spelling missed a page with the other.

import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex, searchIndex, tokenize } from './siteIndex.mjs';

// Whether a search for `query` finds a page that holds only `text`.
function finds(text, query) {
  const index = buildIndex([{ url: '/page', title: '', text }], '2026-01-01T00:00:00.000Z');
  return searchIndex(index, query).length === 1;
}

test('an Amharic word finds its page in each of its spellings', () => {
  // World, sun, peace, work and power, then after, Gondar, number, water and is.
  for (const spellings of [['ዓለም', 'አለም', 'ዐለም'], ['ፀሐይ', 'ጸሐይ', 'ፀሀይ', 'ጸሀይ'], ['ሠላም', 'ሰላም'], ['ሥራ', 'ስራ'],
    ['ኃይል', 'ሃይል', 'ሀይል', 'ኀይል'],
    ['በኋላ', 'በኃላ', 'በሗላ'], ['ጎንደር', 'ጐንደር'], ['ቁጥር', 'ቊጥር'], ['ውሃ', 'ዉሃ'], ['ነው', 'ነዉ']]) {
    for (const written of spellings) {
      for (const query of spellings) {
        assert.ok(finds(`${written} 2026`, query), `the page says ${written}, the visitor asks ${query}`);
      }
    }
  }
});

test('each letter keeps its vowel', () => {
  assert.deepEqual(tokenize('ሐሑሒሓሔሕሖ ኀኁኂኃኄኅኆ'), ['ሀሁሂሀሄህሆ', 'ሀሁሂሀሄህሆ']);
  assert.deepEqual(tokenize('ሠሡሢሣሤሥሦ'), ['ሰሱሲሳሴስሶ']);
  assert.deepEqual(tokenize('ዐዑዒዓዔዕዖ'), ['አኡኢአኤእኦ']);
  assert.deepEqual(tokenize('ፀፁፂፃፄፅፆ'), ['ጸጹጺጻጼጽጾ']);
});

test('a letter such as ኋ or ጐ is stored as the letter people often write in its place', () => {
  assert.deepEqual(tokenize('ሗኋቈቊኰጐዉ'), ['ሀሀቆቁኮጎው']);
});

test('two different Amharic words stay apart', () => {
  // Work and price, then sun and peace.
  assert.ok(!finds('ሥራ', 'ዋጋ'));
  assert.ok(!finds('ፀሐይ', 'ሰላም'));
});
