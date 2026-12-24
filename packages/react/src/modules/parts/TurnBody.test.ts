// The thinking line of a turn while a tool runs: it shows when the site keeps the tool out of `visibleTools`, whose
// call has no line of its own, and gives way to a line or an approval card that shows.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ChatTurn, ToolActivity } from '../../useAiChat.ts';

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

const call = (id: string) => ({ id, name: 'check_stock', arguments: { title: 'Piranesi' } });

function drawn(activities: Partial<ToolActivity>[], { live = true, answer = '' } = {}) {
  const tools = activities.map((activity, index) => ({ call: call(`c${index}`), result: null, ...activity }));
  const turn: ChatTurn = { question: 'Is Piranesi in stock?', answer, tools };
  const html = renderToStaticMarkup(createElement(parts.PartsProvider, {
    locale: 'en',
    children: createElement(parts.TurnBody, { turn, live, stopped: false, view: {}, linkAllowed: () => false,
      attachments: [] }),
  }));
  return { thinking: html.includes('aic-thinking'), row: html.includes('aic-tool-name'),
    card: html.includes('aic-approval') };
}

test('a running tool the site hides leaves the thinking line on screen', () => {
  assert.deepEqual(drawn([{ visible: false }]), { thinking: true, row: false, card: false });
});

test('a running tool with a line of its own takes the place of the thinking line', () => {
  assert.deepEqual(drawn([{}]), { thinking: false, row: true, card: false });
  assert.deepEqual(drawn([{ visible: false }, {}]), { thinking: false, row: true, card: false });
});

test('a hidden tool whose card waits for the visitor shows the card alone, and thinks again once approved', () => {
  const waiting: ToolActivity['approval'] = { status: 'pending', offersKind: true };
  assert.deepEqual(drawn([{ visible: false, approval: waiting, decide: () => undefined }]),
    { thinking: false, row: false, card: true });
  assert.deepEqual(drawn([{ visible: false, approval: { ...waiting, status: 'approved' } }]),
    { thinking: true, row: false, card: false });
});

test('a hidden tool brings no thinking line back once the answer has text or ended', () => {
  assert.equal(drawn([{ visible: false }], { answer: 'Yes, ' }).thinking, false);
  assert.equal(drawn([{ visible: false }], { live: false }).thinking, false);
});
