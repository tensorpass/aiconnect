// The mark that keeps Arabic letters upright in an answer: emphasised words and a stopped answer carry it when they
// hold Arabic letters, whatever other script stands beside them, and carry none in the other scripts. The answer is
// closed to the browser's translator while it streams, since a translator replaces the text nodes React still writes
// into, and open to it once it ends.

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

test('each Markdown heading renders as a heading element at its level from h2 to h6', () => {
  assert.match(draw('# Summary'), /<h2 class="aic-answer-heading">Summary<\/h2>/);
  assert.match(draw('## Root cause'), /<h3 class="aic-answer-heading">Root cause<\/h3>/);
  assert.match(draw('### Step 1'), /<h4 class="aic-answer-heading">Step 1<\/h4>/);
  assert.match(draw('#### Notes'), /<h5 class="aic-answer-heading">Notes<\/h5>/);
  assert.match(draw('##### Deep'), /<h6 class="aic-answer-heading">Deep<\/h6>/);
  assert.match(draw('###### Deepest'), /<h6 class="aic-answer-heading">Deepest<\/h6>/);
  assert.match(draw('Title\n==='), /<h2 class="aic-answer-heading">Title<\/h2>/);
  assert.match(draw('Title\n---'), /<h3 class="aic-answer-heading">Title<\/h3>/);
  assert.match(draw('## Piranesi هي الأنسب لك'), /<h3 class="aic-answer-heading" dir="rtl">Piranesi هي الأنسب لك<\/h3>/);
});
