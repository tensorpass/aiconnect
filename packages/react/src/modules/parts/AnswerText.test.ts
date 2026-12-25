// The answer is closed to the browser's translator while it streams, since a translator replaces the text nodes React
// still writes into, and open to it once it ends.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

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

const parts = await import('../../parts.ts');

const drawn = (streaming: boolean) => renderToStaticMarkup(createElement(parts.PartsProvider, {
  children: createElement(parts.AnswerText, { text: 'Yes, we ship to **France**.', streaming,
    linkAllowed: () => false }),
}));

test('the answer is closed to the browser\'s translator while it streams, and open to it once it ends', () => {
  assert.match(drawn(true), /<div class="aic-answer" translate="no">/);
  assert.match(drawn(false), /<div class="aic-answer">/);
  assert.doesNotMatch(drawn(false), /translate=/);
});
