// The chip's remove button meets WCAG 2.2 SC 2.5.8: it is 24×24 CSS pixels, and the chips above the
// question field leave room for that button where it overlaps the chip.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const attachmentsCss = readFileSync(new URL('./attachments.css', import.meta.url), 'utf8');

function blockAfter(css: string, selector: string): string {
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, `Expected selector ${selector} to exist`);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  assert.ok(open !== -1 && close !== -1, `Expected braces for ${selector}`);
  return css.slice(open + 1, close);
}

test('the chip remove button is at least 24 by 24 CSS pixels and stays unclipped', () => {
  const remove = blockAfter(attachmentsCss, '.aic-chip-remove {');
  assert.match(remove, /width:\s*24px;/);
  assert.match(remove, /height:\s*24px;/);
  assert.match(remove, /inset-block-start:\s*-8px;/);
  assert.match(remove, /inset-inline-end:\s*-8px;/);

  const chips = blockAfter(attachmentsCss, '.aic-field > .aic-chips {');
  assert.match(chips, /padding-block:\s*8px 4px;/);
});
