// Hebrew plan failures call the plan by the word the plan offer uses.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builtInWebMessages } from '../webAccountMessages.ts';
import { heFailures } from './he.ts';

const planCodes = ['plan_inactive', 'plan_budget_spent', 'plan_level_not_included'] as const;

test('Hebrew plan failures call the plan a subscription in the wallet and on the web', () => {
  assert.match(builtInWebMessages.he.plan.text, /מנוי/);
  for (const code of planCodes) {
    const walletLine = heFailures.codes[code];
    const webLine = heFailures.web[code];
    assert.ok(webLine, `Missing Hebrew web message for ${code}`);
    for (const line of [walletLine, webLine]) {
      assert.match(line, /מנוי/, code);
      assert.doesNotMatch(line, /מסלול/, code);
    }
    assert.match(walletLine, /\{wallet\}/, code);
    assert.doesNotMatch(webLine, /\{wallet\}/, code);
  }
  assert.match(heFailures.codes.free_week_used, /מנוי/);
  assert.doesNotMatch(heFailures.codes.free_week_used, /מסלול/);
});
