// The Copy action under a finished answer: it shows once the answer ends, never while it streams or on a
// turn with no answer text, a stopped answer keeps it for the part that arrived, its words come from the
// module messages in the five languages and a site can word it itself, a code block keeps its own Copy
// code beside it, and the copy writes the Markdown as the model wrote it, selecting the answer instead
// when the clipboard is refused.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { builtInModuleMessages } from '../../moduleMessages.ts';
import type { Locale } from '../../pickerMessages.ts';
import type { ChatTurn } from '../../useAiChat.ts';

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

const ANSWER = '## Returns\n\n1. Keep the receipt.\n2. Post it within **30 days**.';

function drawn(answer: string, { live = false, stopped = false, locale = 'en' as Locale, words = {} } = {}) {
  const turn: ChatTurn = { question: 'How do returns work?', answer, tools: [] };
  return renderToStaticMarkup(createElement(parts.PartsProvider, {
    locale,
    moduleMessages: words,
    children: createElement(parts.TurnBody, { turn, live, stopped, view: {}, linkAllowed: () => false,
      attachments: [] }),
  }));
}

const copyButtons = (html: string) => [...html.matchAll(/<button[^>]*class="aic-copy-answer"[^>]*>(.*?)<\/button>/g)]
  .map((match) => match[1].replaceAll(/<[^>]*>/g, ''));

test('a finished answer shows one Copy action under it, with a quiet status region', () => {
  const html = drawn(ANSWER);
  assert.deepEqual(copyButtons(html), ['Copy']);
  assert.ok(html.indexOf('aic-answer') < html.indexOf('aic-copy-answer'), 'the action sits under the answer');
  assert.match(html, /<span class="aic-visually-hidden" role="status"><\/span>/);
});

test('no Copy action while the answer streams, or on a turn with no answer text', () => {
  assert.deepEqual(copyButtons(drawn(ANSWER, { live: true })), []);
  assert.deepEqual(copyButtons(drawn('')), []);
  assert.deepEqual(copyButtons(drawn('  \n ')), []);
  assert.deepEqual(copyButtons(drawn('', { live: true })), []);
});

test('a stopped answer keeps the Copy action for the part that arrived', () => {
  const html = drawn(ANSWER, { stopped: true });
  assert.deepEqual(copyButtons(html), ['Copy']);
  assert.match(html, /Answer stopped/);
});

test('every language words the action, and the button reads it', () => {
  const words = { en: 'Copy', fr: 'Copier', he: 'העתקה', ar: 'نسخ', zh: '复制' };
  for (const [locale, word] of Object.entries(words)) {
    assert.equal(builtInModuleMessages[locale as Locale].copyAnswer, word, locale);
    assert.deepEqual(copyButtons(drawn(ANSWER, { locale: locale as Locale })), [word], locale);
  }
});

test('a site words the action itself, and one that does not keeps the built in word', () => {
  assert.deepEqual(copyButtons(drawn(ANSWER, { words: { copyAnswer: 'Copy this answer' } })), ['Copy this answer']);
  assert.deepEqual(copyButtons(drawn(ANSWER, { words: { send: 'Go' } })), ['Copy']);
});

test('an answer with a code block keeps Copy code inside it and Copy under it', () => {
  const html = drawn('Run this:\n\n```sh\nnpm run build\n```\n\nThen restart.');
  assert.match(html, /class="aic-code-copy"[^>]*>.*?<span>Copy code<\/span>/);
  assert.deepEqual(copyButtons(html), ['Copy']);
});

test('the copy writes the Markdown as written, and a refused clipboard selects the answer', async () => {
  const { copyTextOrSelect } = await import('./CopyAnswer.tsx');
  const written: string[] = [];
  let selected = 0;
  const select = () => {
    selected += 1;
  };
  assert.equal(await copyTextOrSelect(ANSWER, async (text) => {
    written.push(text);
  }, select), true);
  assert.deepEqual(written, [ANSWER]);
  assert.equal(selected, 0);
  assert.equal(await copyTextOrSelect(ANSWER, async () => {
    throw new Error('refused');
  }, select), false);
  assert.equal(selected, 1);
});

test('the action is quiet, with a 44 pixel tap area on touch screens', () => {
  const css = readFileSync(new URL('../styles/turn.css', import.meta.url), 'utf8');
  assert.match(css, /\.aic-copy-answer \{[^}]*color: var\(--aic-muted\)/);
  assert.match(css, /@media \(pointer: coarse\) \{[^}]*\.aic-copy-answer \{[^}]*min-height: 44px/);
});
