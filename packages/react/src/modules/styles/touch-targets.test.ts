import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function mobileBlock(file: string): string {
  const css = readFileSync(new URL(file, import.meta.url), 'utf8');
  const start = css.indexOf('@media (pointer: coarse), (');
  assert.notEqual(start, -1, `${file} has a coarse-pointer block`);
  return css.slice(start);
}

test('launcher is a 44px touch target on coarse pointers and small screens', () => {
  assert.match(mobileBlock('./launchers.css'), /\.aic-launcher \{[^}]*height: 44px;/);
});

test('round and text buttons are 44px touch targets', () => {
  const block = mobileBlock('./base.css');
  assert.match(block, /\.aic-round \{[^}]*width: 44px;[^}]*height: 44px;/);
  assert.match(block, /\.aic-text-button \{[^}]*min-height: 44px;/);
});

test('send button is a 44px touch target', () => {
  assert.match(mobileBlock('./composer.css'), /\.aic-send \{[^}]*width: 44px;[^}]*height: 44px;/);
});

test('search suggestions are 44px touch targets', () => {
  assert.match(mobileBlock('./search.css'), /\.aic-search \.aic-suggestion \{[^}]*min-height: 44px;/);
});
