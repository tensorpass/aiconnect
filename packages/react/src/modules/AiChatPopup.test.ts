// The popup's floating button uses the site's label while closed and the translated close label while open.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AiConnect } from '@tensorpass/aiconnect';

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

const { AiConnectProvider } = await import('../AiConnectProvider.tsx');
const { AiChatPopup } = await import('./AiChatPopup.tsx');

function button(open: boolean, launcherLabel?: string) {
  const html = renderToStaticMarkup(createElement(AiConnectProvider, {
    client: new AiConnect(), locale: 'fr', children: createElement(AiChatPopup, { system: '', open, launcherLabel }),
  }));
  const tag = html.match(/<button[^>]*class="aic-fab"[^>]*>/)?.[0];
  assert.ok(tag);
  return { name: tag.match(/aria-label="([^"]*)"/)?.[1], title: tag.match(/title="([^"]*)"/)?.[1] };
}

test('the popup uses the site label only while closed, for both its accessible name and tooltip', () => {
  const close = { name: 'Fermer la conversation', title: 'Fermer la conversation' };
  assert.deepEqual(button(false), { name: 'Ouvrir la conversation', title: 'Ouvrir la conversation' });
  assert.deepEqual(button(true), close);
  assert.deepEqual(button(false, 'Aide'), { name: 'Aide', title: 'Aide' });
  assert.deepEqual(button(true, 'Aide'), close);
});
