import assert from 'node:assert/strict';
import test from 'node:test';

import { productSummary, productTools, sizeAvailability } from './product.mjs';

test('productSummary exposes the facts shoppers ask about', () => {
  const summary = productSummary();
  assert.equal(summary.name, 'Trail Runner X2');
  assert.equal(summary.waterproof, true);
  assert.match(summary.shipping, /2-4 business days/);
});

test('sizeAvailability reports stock per size', () => {
  assert.deepEqual(sizeAvailability(41), {
    sizeEu: 41,
    available: true,
    stock: 7,
    note: 'In stock.',
  });
  assert.equal(sizeAvailability(42).available, false);
  assert.equal(sizeAvailability(39).note, 'This size is not offered.');
});

test('productTools answers get_product and check_size', async () => {
  const tools = await productTools.listTools();
  assert.deepEqual(
    tools.map((tool) => tool.name),
    ['get_product', 'check_size'],
  );
  const product = JSON.parse(await productTools.callTool('get_product'));
  assert.equal(product.brand, 'NorthPeak');
  const size = JSON.parse(await productTools.callTool('check_size', { sizeEu: 43 }));
  assert.equal(size.available, true);
  await assert.rejects(() => productTools.callTool('nope'), /Unknown tool/);
});
