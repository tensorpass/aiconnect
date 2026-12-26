
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatTurn } from '@tensorpass/aiconnect-react';
import { BOOKS, SEARCH_BOOKS } from '../bookCatalog.ts';
import { foundBooks } from './bookSearchResults.ts';

function makeTurn(results: Array<{ result: string | null; name?: string }>): ChatTurn {
  return {
    question: 'Recommend a book',
    answer: '',
    tools: results.map(({ result, name }, index) => ({
      call: { id: `call-${index}`, name: name ?? SEARCH_BOOKS, arguments: {} },
      result,
    })),
  };
}

test('returns valid books from a successful search', () => {
  assert.deepEqual(foundBooks(makeTurn([
    { result: JSON.stringify([BOOKS[0]]) },
  ])), [BOOKS[0]]);
});

test('ignores malformed JSON', () => {
  assert.deepEqual(foundBooks(makeTurn([
    { result: '[invalid json' },
  ])), []);
});

test('ignores a JSON object instead of an array', () => {
  assert.deepEqual(foundBooks(makeTurn([
    { result: JSON.stringify({ books: [BOOKS[0]] }) },
  ])), []);
});

test('ignores invalid book records', () => {
  assert.deepEqual(foundBooks(makeTurn([
    { result: JSON.stringify([{ title: 'Incomplete book' }]) },
  ])), []);
});

test('keeps valid books and ignores invalid records in the same result', () => {
  assert.deepEqual(foundBooks(makeTurn([
    { result: JSON.stringify([BOOKS[0], { title: 'Incomplete book' }]) },
  ])), [BOOKS[0]]);
});

test('continues processing other tool results after malformed JSON', () => {
  assert.deepEqual(foundBooks(makeTurn([
    { result: '[invalid json' },
    { result: JSON.stringify([BOOKS[1]]) },
  ])), [BOOKS[1]]);
});

test('ignores results from other tools and tool errors', () => {
  assert.deepEqual(foundBooks(makeTurn([
    { result: JSON.stringify([BOOKS[0]]), name: 'another_tool' },
    { result: 'Tool error: Search failed' },
  ])), []);
});

test('deduplicates books by title across tool results', () => {
  assert.deepEqual(foundBooks(makeTurn([
    { result: JSON.stringify([BOOKS[0]]) },
    { result: JSON.stringify([BOOKS[0], BOOKS[1]]) },
  ])), [BOOKS[0], BOOKS[1]]);
});
