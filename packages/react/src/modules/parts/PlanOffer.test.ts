// The plan offer's subscription read: a late answer of a superseded or unmounted offer is ignored, so New chat
// after a focus check does not resend the cleared question.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import type { ConnectionState } from '@tensorpass/aiconnect';

registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith('.tsx')) {
      return nextLoad(url, context);
    }
    const source = readFileSync(fileURLToPath(url), 'utf8');
    const { code } = transformSync(source, { loader: 'tsx', jsx: 'automatic', format: 'esm' });
    return { format: 'module', source: code, shortCircuit: true };
  },
});

const { offersPlan, takeSubscription } = await import('./PlanOffer.tsx');

const connected = {
  status: 'connected',
  account: 'tensorpass',
  providerName: 'TensorPass',
  model: 'quick',
  reads: { image: false, pdf: false },
} as ConnectionState;

const plans = [{ id: 'pro', name: 'Pro', levels: ['quick'], price: { amount: 2000, currency: 'usd' } }];
const active = { status: 'active', plan: 'pro', levels: ['quick'], plans };
const inactive = { status: 'none', plan: null, levels: [], plans };

test('the offer shows only for a TensorPass account whose plan is inactive', () => {
  assert.equal(offersPlan('plan_inactive', connected), true);
  assert.equal(offersPlan('plan_budget_spent', connected), false);
  assert.equal(offersPlan('plan_inactive', { ...connected, account: 'openrouter' }), false);
  assert.equal(offersPlan('plan_inactive', { ...connected, status: 'disconnected' } as ConnectionState), false);
});

test('a subscription answer of the current read activates or shows the plans', () => {
  assert.deepEqual(takeSubscription(active, 2, 2), { kind: 'active' });
  assert.deepEqual(takeSubscription(inactive, 1, 1), { kind: 'ready', plans });
});

test('a subscription answer of a superseded or unmounted read is ignored', () => {
  // A later focus or Try again started a newer read (superseded).
  assert.equal(takeSubscription(active, 1, 2), null);
  // The offer left the page (unmounted); generation advanced in cleanup.
  assert.equal(takeSubscription(active, 3, 4), null);
  assert.equal(takeSubscription(inactive, 1, 3), null);
});
