// Chinese plan failures call the plan by the word the plan offer uses.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builtInWebMessages } from '../webAccountMessages.ts';
import { zhFailures } from './zh.ts';

const planCodes = ['plan_inactive', 'plan_budget_spent', 'plan_level_not_included'] as const;

test('Chinese plan failures call the plan a subscription in the wallet and on the web', () => {
  assert.match(builtInWebMessages.zh.plan.text, /订阅/);
  for (const code of planCodes) {
    const walletLine = zhFailures.codes[code];
    const webLine = zhFailures.web[code];
    assert.ok(webLine, `Missing Chinese web message for ${code}`);
    for (const line of [walletLine, webLine]) {
      assert.match(line, /订阅/, code);
      assert.doesNotMatch(line, /套餐/, code);
    }
    assert.match(walletLine, /\{wallet\}/, code);
    assert.doesNotMatch(webLine, /\{wallet\}/, code);
  }
  assert.match(zhFailures.codes.free_week_used, /订阅/);
  assert.doesNotMatch(zhFailures.codes.free_week_used, /套餐/);
});
