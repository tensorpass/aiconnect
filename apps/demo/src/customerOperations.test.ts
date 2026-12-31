import { test } from 'node:test';
import assert from 'node:assert/strict';
import { customerOperationsTools } from './customerOperationsTools.ts';

import {
  searchCustomer,
  logComplaint,
  trackComplaint,
} from './customerOperations.ts';

test('Search for an existing customer', () => {
  const results = searchCustomer('Ada');

  assert.equal(results.length, 1);
  assert.equal(results[0].name, 'Ada Johnson');
});

test('Search for an unknown customer', () => {
  const results = searchCustomer('Unknown');

  assert.equal(results.length, 0);
});

test('Log a complaint for an existing customer', () => {
  const result = logComplaint('C001', 'Delayed delivery');

  assert.ok(!('error' in result));
  assert.equal(result.customerId, 'C001');
  assert.equal(result.status, 'Open');
});

test('Reject a complaint for an unknown customer', () => {
  const result = logComplaint('C999', 'Late delivery');

  assert.ok('error' in result);
});

test('Track an existing complaint', () => {
  const result = trackComplaint('T001');

  assert.ok(!('error' in result));
  assert.equal(result.status, 'Open');
});

test('Reject an unknown complaint reference', () => {
  const result = trackComplaint('T999');

  assert.ok('error' in result);
});
test('AI can see all three customer operations tools', async () => {
  const tools = await customerOperationsTools.listTools();

  assert.equal(tools.length, 3);
  assert.ok(tools.some((tool) => tool.name === 'search_customer'));
  assert.ok(tools.some((tool) => tool.name === 'log_complaint'));
  assert.ok(tools.some((tool) => tool.name === 'track_complaint'));
});

test('AI can search for a customer', async () => {
  const result = await customerOperationsTools.callTool(
    'search_customer',
    { query: 'Ada' },
  );

  assert.ok(String(result).includes('Ada Johnson'));
});

test('AI can track a complaint', async () => {
  const result = await customerOperationsTools.callTool(
    'track_complaint',
    { complaintId: 'T001' },
  );

  assert.ok(String(result).includes('Delayed delivery'));
});

test('AI rejects an unknown tool', async () => {
  await assert.rejects(
    customerOperationsTools.callTool('unknown_tool', {}),
    /Unknown tool/,
  );
});