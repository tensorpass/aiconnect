// The demo's book search: a page limit sent as a number or as a numeric string, and a mood the catalog uses, filter
// the books, and any other value answers an error the model can read in place of a search without the filter.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readMaxPages, readMood, searchBooks } from './bookCatalog.ts';
import type { BookSearch } from './bookCatalog.ts';

function titles(found: BookSearch): string[] {
  assert.ok('books' in found);
  return found.books.map((book) => book.title);
}

test('a limit given as a number or as a numeric string keeps the books that fit it', () => {
  assert.deepEqual(titles(searchBooks({ maxPages: 300 })), ['Piranesi', 'Gilead']);
  for (const maxPages of ['300', ' 300 ', '3e2', '300.5']) {
    assert.deepEqual(titles(searchBooks({ maxPages })), ['Piranesi', 'Gilead'], maxPages);
  }
  assert.deepEqual(titles(searchBooks({ mood: 'calm', maxPages: '250' })), ['Gilead']);
});

test('no limit, or null, finds books of any length', () => {
  assert.equal(titles(searchBooks({})).length, 5);
  assert.equal(titles(searchBooks({ maxPages: null })).length, 5);
});

test('a limit that is no number is an error naming the expected type and the value sent', () => {
  for (const maxPages of ['300 pages', 'abc', '', true, [300], 'Infinity', Number.NaN, { pages: 300 }]) {
    const found = searchBooks({ maxPages });
    assert.ok('error' in found, JSON.stringify(maxPages));
    assert.match(found.error, /^maxPages must be a number of pages/);
  }
  assert.deepEqual(readMaxPages('300 pages'), {
    error: 'maxPages must be a number of pages, such as 300, or left out. It was "300 pages".',
  });
});

test('a mood the catalog uses finds its books, whatever its case or the spaces around it', () => {
  for (const mood of ['calm', 'Calm', ' calm ', 'CALM']) {
    assert.deepEqual(titles(searchBooks({ mood })), ['Piranesi', 'Gilead'], mood);
  }
});

test('no mood, or null, finds books of any mood', () => {
  assert.equal(titles(searchBooks({ mood: null })).length, 5);
});

test('a mood the catalog does not use, or no string, is an error naming the moods and the value sent', () => {
  for (const mood of ['cozy', 'calm, hopeful', '', ['calm'], 42, true, { mood: 'calm' }]) {
    const found = searchBooks({ mood });
    assert.ok('error' in found, JSON.stringify(mood));
    assert.match(found.error, /^mood must be one of adventurous, calm, /);
  }
  assert.deepEqual(readMood('cozy'), {
    error: 'mood must be one of adventurous, calm, cold, cosy, dreamy, funny, hopeful, mysterious, thoughtful, '
      + 'or left out. It was "cozy".',
  });
});
