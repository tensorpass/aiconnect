// Checks that the header's account badge gives way in the same order for every account (#1547): the model's
// tag takes only the room the name leaves, the name ends in an ellipsis rather than the row cutting it
// mid-word, and on a narrow header the lead words go for a wallet account too, not only for a web account.
// The browser behaviour these rules give is checked in apps/demo/e2e/accountBadge.e2e.ts.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const conversationCss = readFileSync(new URL('./conversation.css', import.meta.url), 'utf8')
  // Comments carry braces and commas of their own, so the rules are read from the stylesheet without them.
  .replace(/\/\*[\s\S]*?\*\//g, '');

// Every rule whose selector list holds `selector`, with its declarations.
function rules(selector: string): string[] {
  const found: string[] = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(conversationCss)) !== null) {
    const selectors = (match[1] ?? '').split(',').map((part) => part.trim());
    if (selectors.includes(selector)) {
      found.push(match[2] ?? '');
    }
  }
  return found;
}

function declarations(selector: string): string {
  const all = rules(selector);
  assert.ok(all.length > 0, `Expected a rule for ${selector}`);
  return all.join('\n');
}

function valueOf(declarationsText: string, property: string): string {
  const match = new RegExp(`(?:^|[;{\\s])${property}:\\s*([^;]+);`).exec(declarationsText);
  const value = match?.[1]?.trim();
  assert.ok(value !== undefined, `Expected a ${property} declaration`);
  return value;
}

test('.aic-account-name ends in an ellipsis instead of the row cutting it mid-word', () => {
  const name = declarations('.aic-account-name');
  assert.equal(valueOf(name, 'overflow'), 'hidden');
  assert.equal(valueOf(name, 'text-overflow'), 'ellipsis');
  assert.equal(valueOf(name, 'white-space'), 'nowrap');
  assert.equal(valueOf(name, 'max-width'), '100%', '.aic-account-name must not grow past the row');
});

test('the model tag takes only the room the account name leaves', () => {
  const model = declarations('.aic-account-model');
  // A basis of 0 with a grow of 1 gives the tag the leftover room, and max-content stops it from taking more.
  assert.equal(valueOf(model, 'flex'), '1 1 0');
  assert.equal(valueOf(model, 'max-width'), 'max-content');
});

test('on a narrow header the lead words go for a wallet account too, and a web one keeps its own threshold', () => {
  const container = /@container aic-head \(max-width: 240px\)\s*\{([\s\S]*?)\n\}/.exec(conversationCss);
  assert.ok(container !== null, 'Expected the header container query');
  const rule = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  let hidden = false;
  while ((match = rule.exec(container[1] ?? '')) !== null) {
    const selectors = (match[1] ?? '').split(',').map((part) => part.trim());
    if (selectors.includes('.aic-account-lead') && /display:\s*none/.test(match[2] ?? '')) {
      hidden = true;
    }
  }
  assert.ok(hidden, 'Expected .aic-account-lead to be hidden for every account inside the container query');
  // A web account keeps the 300px threshold it had: its model name holds its whole width, so its lead words
  // still go on a wider header than a wallet account's.
  assert.ok(
    /@container aic-head \(max-width: 300px\)\s*\{[\s\S]*?\.aic-account\[data-web\] \.aic-account-lead\s*\{[\s\S]*?display:\s*none/.test(
      conversationCss,
    ),
    'Expected a web account to keep the 300px container query for its lead words',
  );
});
