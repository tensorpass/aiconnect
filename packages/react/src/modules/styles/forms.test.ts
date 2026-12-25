// Checks that a chat covering a phone's screen also paints past its own edges. With the keyboard open, Safari on an
// iPhone draws its address pill and the keyboard's bar over a strip under the visual viewport, where the page showed.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const formsCss = readFileSync(new URL('./forms.css', import.meta.url), 'utf8');

function ruleAfter(css: string, selector: string): string {
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, `Expected selector ${selector} to exist`);
  return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
}

test('a panel or popup that covers a phone paints its surface under the keyboard bar', () => {
  const phone = formsCss.slice(formsCss.indexOf('@media (max-width: 640px)'));
  assert.match(ruleAfter(phone, '.aic-popup {'), /box-shadow: 0 0 0 100vmax var\(--aic-surface\);/);
});

test('the full page paints its ground under the keyboard bar', () => {
  assert.match(ruleAfter(formsCss, '\n.aic-page {'), /box-shadow: 0 0 0 100vmax var\(--aic-ground\);/);
});