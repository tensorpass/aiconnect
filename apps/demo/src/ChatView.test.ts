// The demo's chat view: a turn that failed before any tool ran shows that it was omitted from history,
// offers Try again while it is the last turn with no answer, and leaves post-tool failures unmarked.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ChatTurn } from '@tensorpass/aiconnect-react';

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

const { ChatView } = await import('./ChatView.tsx');

const noop = () => undefined;

function renderView(
  turns: ChatTurn[],
  options: { busy?: boolean; error?: string | null; dropFailedTurn?: () => void } = {},
): string {
  return renderToStaticMarkup(createElement(ChatView, {
    turns,
    busy: options.busy ?? false,
    error: options.error ?? null,
    send: noop,
    stop: noop,
    dropFailedTurn: options.dropFailedTurn,
  }));
}

test('a pre-tool failed turn shows an omitted-from-history notice and Try again when retryable', () => {
  const html = renderView(
    [{ question: 'My name is Sanjay.', answer: '', tools: [], failed: true }],
    { error: 'Provider failed.', dropFailedTurn: noop },
  );
  assert.match(html, /class="failed"/);
  assert.match(html, /omitted from conversation history/i);
  assert.match(html, /role="alert"/);
  assert.match(html, /<button[^>]*>Try again<\/button>/);
});

test('a pre-tool failed turn keeps its failed notice after a follow-up turn clears the error', () => {
  const html = renderView([
    { question: 'My name is Sanjay.', answer: '', tools: [], failed: true },
    { question: 'What is my name?', answer: 'I do not know.', tools: [] },
  ]);
  assert.match(html, /class="failed"/);
  assert.doesNotMatch(html, /Try again/);
});

test('a failed turn with partial answer, busy state, or no dropFailedTurn hides Try again', () => {
  const partial = renderView(
    [{ question: 'My name is Sanjay.', answer: 'Let me', tools: [], failed: true }],
    { error: 'Provider failed.', dropFailedTurn: noop },
  );
  assert.match(partial, /class="failed"/);
  assert.doesNotMatch(partial, /Try again/);

  const whileBusy = renderView(
    [{ question: 'My name is Sanjay.', answer: '', tools: [], failed: true }],
    { busy: true, error: 'Provider failed.', dropFailedTurn: noop },
  );
  assert.doesNotMatch(whileBusy, /Try again/);

  const withoutDrop = renderView(
    [{ question: 'My name is Sanjay.', answer: '', tools: [], failed: true }],
    { error: 'Provider failed.' },
  );
  assert.doesNotMatch(withoutDrop, /Try again/);
});

test('a post-tool failure is neither marked omitted nor offered drop-based Try again', () => {
  const html = renderView(
    [{
      question: 'Find a calm book.',
      answer: '',
      tools: [{ call: { id: 'c1', name: 'search_books', arguments: { mood: 'calm' } }, result: '[]' }],
    }],
    { error: 'Provider failed.', dropFailedTurn: noop },
  );
  assert.doesNotMatch(html, /class="failed"/);
  assert.doesNotMatch(html, /Try again/);
  assert.match(html, /class="error"/);
});
