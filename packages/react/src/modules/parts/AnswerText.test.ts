// A Markdown heading of the answer is a real heading, an h3 to h6 under the module's h2 title, so a screen reader lists
// the answer's sections. The mark that keeps Arabic letters upright in an answer: emphasised words and a stopped answer
// carry it when they hold Arabic letters, whatever other script stands beside them, and carry none in the other
// scripts. The answer is closed to the browser's translator while it streams, since a translator replaces the text
// nodes React still writes into, and open to it once it ends.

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

const { AnswerText } = await import('./AnswerText.tsx');

function draw(text: string, blocked = false, streaming = false): string {
  return renderToStaticMarkup(createElement(AnswerText, {
    text, blocked, streaming, linkAllowed: () => true,
  }));
}

test('only a link to another origin opens a new tab, even when the site gives a full address', (t) => {
  Object.assign(globalThis, { location: { origin: 'https://shop.test' } });
  t.after(() => Reflect.deleteProperty(globalThis, 'location'));
  for (const href of ['/books', 'https://shop.test/books', 'https://SHOP.test:443/#shelf']) {
    assert.ok(draw(`[Books](${href})`).includes(`<a href="${href}">Books</a>`), href);
  }
  for (const href of ['https://shop.test.example/books', 'http://shop.test/books', 'https://shop.test:8443/']) {
    assert.match(draw(`[Books](${href})`), /target="_blank" rel="noreferrer"/);
  }
});

test('emphasised words that hold Arabic letters are marked, the other scripts are not', () => {
  assert.match(draw('كتاب *قبل النوم* هادئ'), /<em data-arabic="true">قبل النوم<\/em>/);
  assert.match(draw('Read *رواية Piranesi* tonight'), /<em data-arabic="true">رواية Piranesi<\/em>/);
  assert.match(draw('*اقرأ **الليلة***'), /<em data-arabic="true">/);
  assert.match(draw('اقرأ *Piranesi* الليلة'), /<em>Piranesi<\/em>/);
  assert.match(draw('*לפני השינה*'), /<em>לפני השינה<\/em>/);
});

test('a stopped answer in Arabic is marked, one in English and an answer that was not stopped are not', () => {
  const arabic = 'اسأل عمّا تبحث عنه هنا.';
  assert.match(draw(arabic, true), /^<div class="aic-answer" data-blocked="true" data-arabic="true">/);
  assert.match(draw('Ask about this site.', true), /^<div class="aic-answer" data-blocked="true">/);
  assert.match(draw(arabic), /^<div class="aic-answer">/);
});

test('the answer is closed to the browser\'s translator while it streams, and open to it once it ends', () => {
  const text = 'Yes, we ship to **France**.';
  assert.match(draw(text, false, true), /^<div class="aic-answer" translate="no">/);
  assert.doesNotMatch(draw(text), /translate=/);
});

test('a heading of the answer is an h3 to h6 under the module\'s h2 title, and a paragraph stays a paragraph', () => {
  assert.equal(
    draw('## Root cause\n\nThe alias is missing.'),
    '<div class="aic-answer"><h3 class="aic-answer-heading">Root cause</h3><p>The alias is missing.</p></div>',
  );
  const levels = (text: string) => [...draw(text).matchAll(/<(h\d)/g)].map((match) => match[1]);
  assert.deepEqual(levels('# One\n\n## Two\n\n### Three\n\n#### Four\n\n##### Five\n\n###### Six'),
    ['h3', 'h3', 'h4', 'h5', 'h6', 'h6']);
  assert.deepEqual(levels('Shipping\n===\n\nReturns\n---'), ['h3', 'h3']);
});
