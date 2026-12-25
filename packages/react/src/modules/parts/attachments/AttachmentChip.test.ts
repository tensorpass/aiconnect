// The file chip's size, drawn in each shipped language: the size sits in a <bdi>, so a Hebrew page keeps
// "248 kB" in that order and an Arabic page keeps its own unit, which dir="ltr" would reverse.
// A Hebrew size that rounds to 1 can be written with the unit first and a right-to-left mark;
// that string sets dir="rtl" so the isolate does not draw the unit before the number.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Locale } from '../../../pickerMessages.ts';
import { fileSize } from './fileSize.ts';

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

const { PartsProvider } = await import('../PartsProvider.tsx');
const { AttachmentChip } = await import('./AttachmentChip.tsx');

const BYTES = 248 * 1024;

function drawn(locale: Locale, size = BYTES): string {
  return renderToStaticMarkup(createElement(PartsProvider, {
    locale,
    children: createElement(AttachmentChip, {
      name: 'notes.pdf', size, kind: 'pdf', onRemove: () => undefined,
    }),
  }));
}

function escaped(size: string): string {
  return size.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test('a document chip isolates its file size so Hebrew keeps 248 kB and Arabic keeps its unit', () => {
  for (const locale of ['en', 'he', 'ar', 'fr', 'zh'] as Locale[]) {
    const html = drawn(locale);
    const size = escaped(fileSize(BYTES, locale));
    assert.match(html, new RegExp(`<span class="aic-chip-size"><bdi>${size}</bdi></span>`));
    assert.doesNotMatch(html, /<bdi dir="ltr">/);
  }
  assert.equal(fileSize(BYTES, 'he'), '248 kB');
  assert.match(fileSize(BYTES, 'ar'), /^248 /);
});

test('a Hebrew size that rounds to 1 keeps the unit after the number', () => {
  for (const bytes of [900, 1535, 1024 * 1024, 1_100_000]) {
    for (const locale of ['en', 'he', 'ar'] as Locale[]) {
      const label = fileSize(bytes, locale);
      const html = drawn(locale, bytes);
      const size = escaped(label);
      if (label.includes('\u200f')) {
        assert.match(html, new RegExp(`<span class="aic-chip-size"><bdi dir="rtl">${size}</bdi></span>`));
      } else {
        assert.match(html, new RegExp(`<span class="aic-chip-size"><bdi>${size}</bdi></span>`));
        assert.doesNotMatch(html, /<bdi dir="rtl">/);
      }
      assert.doesNotMatch(html, /<bdi dir="ltr">/);
    }
  }
});
