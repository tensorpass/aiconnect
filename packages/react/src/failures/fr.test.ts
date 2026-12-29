// French plan failures call the TensorPass plan by the word the plan offer uses.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builtInWebMessages } from '../webAccountMessages.ts';
import { frFailures } from './fr.ts';

test('French plan failures name the plan with the word of the plan offer, in the wallet and on the web', () => {
  const { codes, web } = frFailures;
  assert.match(builtInWebMessages.fr.plan.text, /abonnement/);
  const lines = [
    codes.plan_inactive, codes.plan_budget_spent, codes.plan_level_not_included, codes.free_week_used,
    web.plan_inactive, web.plan_budget_spent, web.plan_level_not_included,
  ];
  for (const line of lines) {
    assert.ok(line);
    assert.match(line, /abonnement/);
    assert.doesNotMatch(line, /forfait/);
  }
});
