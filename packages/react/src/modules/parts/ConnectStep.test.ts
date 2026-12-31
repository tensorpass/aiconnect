// ConnectStep on a site where TensorPass's free answers ended (`free_used`, `free_busy`, `free_refused`):
// - On an empty welcome state (`pending: false`), show ChoicesCard ("Connect your AI") rather than FreeInvitation
//   with no conversation above it (#2171).
// - Under a waiting/pending question (`pending: true`), keep FreeInvitation and preserve #2211's `answered` rule:
//   show "Keep the conversation going" only when `answered` is true, and the reason line alone when false.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AiConnect, ConnectionState } from '@tensorpass/aiconnect';

registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith('.tsx')) {
      return nextLoad(url, context);
    }
    let source = readFileSync(fileURLToPath(url), 'utf8');
    // Render the client's real state instead of the SSR checking snapshot.
    if (url.endsWith('/AiConnectProvider.tsx')) {
      source = source.replace('() => SERVER_STATE', '() => client.state');
    }
    const { code } = transformSync(source, { loader: 'tsx', jsx: 'automatic', format: 'esm' });
    return { format: 'module', source: code, shortCircuit: true };
  },
});

const { AiConnectProvider } = await import('../../AiConnectProvider.tsx');
const { ConnectStep } = await import('./ConnectStep.tsx');

const NO_ACTION = () => undefined;

function renderStep(state: ConnectionState, pending: boolean, answered = false): string {
  const client = {
    state,
    subscribe: () => NO_ACTION,
    webAccounts: ['tensorpass', 'openrouter'],
    walletRoute: { kind: 'install', browser: 'chrome', url: 'https://example.com' },
    connect: async () => undefined,
    connectWebAccount: async () => undefined,
  } as unknown as AiConnect;
  return renderToStaticMarkup(
    createElement(AiConnectProvider, {
      client,
      locale: 'en',
      children: createElement(ConnectStep, { pending, answered }),
    }),
  );
}

test('ConnectStep shows ChoicesCard when empty and FreeInvitation when pending after free answers end', () => {
  const cases = [
    { ended: 'free_used', reason: 'You have used the free answers of this site.' },
    { ended: 'free_busy', reason: 'Free answers are paused on this site for today.' },
    { ended: 'free_refused', reason: 'Free answers are not available here.' },
  ] as const;

  for (const { ended, reason } of cases) {
    const state: ConnectionState = { status: 'noWallet', free: { left: 0, ended } };

    // Empty state: must render ChoicesCard ("Connect your AI"), NOT FreeInvitation's reason line.
    const empty = renderStep(state, false, false);
    assert.ok(
      !empty.includes(reason),
      `${ended} empty state must not render FreeInvitation reason (${reason})`,
    );
    assert.ok(
      !empty.includes('Keep the conversation going'),
      `${ended} empty state must not show Keep the conversation going`,
    );
    assert.ok(empty.includes('Connect your AI'), `${ended} empty state should offer Connect your AI`);

    // Pending unanswered first question (#2211): reason line alone, NO "Keep the conversation going".
    const waitingUnanswered = renderStep(state, true, false);
    assert.ok(
      waitingUnanswered.includes(reason),
      `${ended} pending unanswered question must render FreeInvitation reason (${reason})`,
    );
    assert.ok(
      !waitingUnanswered.includes('Keep the conversation going'),
      `${ended} pending unanswered question must omit Keep the conversation going (#2211)`,
    );

    // Pending after a prior answered turn (#2211): FreeInvitation WITH "Keep the conversation going".
    const waitingAnswered = renderStep(state, true, true);
    assert.ok(
      waitingAnswered.includes('Keep the conversation going'),
      `${ended} pending answered conversation must show Keep the conversation going`,
    );
  }
});
