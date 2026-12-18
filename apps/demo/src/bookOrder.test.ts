// The demo's order tool: an order reads as the book of the catalog and its copies, copies left out are one, and a
// book the catalog does not hold or a count that is no whole number from 1 to 5 is an error the model can read.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readOrder } from './bookOrder.ts';

test('an order for a book of the catalog gives the book and the copies asked for', () => {
  assert.deepEqual(readOrder({ title: 'Piranesi', copies: 3 }), { title: 'Piranesi', copies: 3 });
});

test('copies left out, or null, make one copy', () => {
  assert.deepEqual(readOrder({ title: 'Gilead' }), { title: 'Gilead', copies: 1 });
  assert.deepEqual(readOrder({ title: 'Gilead', copies: null }), { title: 'Gilead', copies: 1 });
});

test('an order takes 1 to 5 copies, so both ends are kept and the count past each end is an error', () => {
  for (const copies of [1, 5]) {
    assert.deepEqual(readOrder({ title: 'The Hobbit', copies }), { title: 'The Hobbit', copies });
  }
  // A count that is no whole number, as a model may write one, fails the same way as one out of range.
  for (const copies of [0, 6, -1, 2.5, 'abc', '', Number.NaN]) {
    const order = readOrder({ title: 'The Hobbit', copies });
    assert.ok('error' in order, String(copies));
    assert.equal(order.error, 'copies must be a whole number from 1 to 5.');
  }
});

test('a book the catalog does not hold is an error naming the title sent', () => {
  assert.deepEqual(readOrder({ title: 'Dune' }), { error: 'The catalog holds no book titled "Dune".' });
});
