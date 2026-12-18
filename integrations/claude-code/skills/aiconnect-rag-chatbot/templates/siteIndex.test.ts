// Search must count ordinary words even when they name inherited properties of an object.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildIndex, searchIndex } from './siteIndex.mjs';

test('site search finds constructor after loading the index from JSON', () => {
  const page = { url: 'https://example.org/classes', title: 'Classes', text: 'Define a constructor.' };
  const other = { url: 'https://example.org/types', title: 'Types', text: 'Define a type.' };
  const index = JSON.parse(JSON.stringify(buildIndex([page, other])));
  assert.deepEqual(searchIndex(index, 'constructor').map(hit => hit.url), [page.url]);
  assert.equal(index.passages[0].terms.constructor, 1);
  assert.equal(index.documentFrequency.constructor, 1);
  assert.equal(searchIndex(index, 'type constructor').length, 2);
});
