// The search bar's plan offer when a TensorPass account has no plan or used its week of free answers:
// `free_week_used` passes `weekUsed` to PlanOffer so the visitor reads that this week's free answers are used and
// come back on Monday, while `plan_inactive` keeps the no-plan offer.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ConnectionState, WalletFailureCode } from '@tensorpass/aiconnect';
import { builtInFailureMessages, builtInMessages, builtInModuleMessages } from '../messages.ts';
import type { Locale } from '../messages.ts';
import { builtInWebMessages } from '../webAccountMessages.ts';

interface SearchTestState {
  connect: unknown;
  chat: unknown;
}

const searchTest: SearchTestState = { connect: null, chat: null };
Object.assign(globalThis, { aiSearchTestState: searchTest });

const providerStandIn = 'export function useAiConnect() { return globalThis.aiSearchTestState.connect; }';
const chatStandIn = [
  'export function useModuleChat() { return globalThis.aiSearchTestState.chat; }',
  'export function endedFree() { return false; }',
  'export function usedUp() { return false; }',
].join('\n');
const noopStandIn = 'export function useConversationEnd() {}';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith('/AiConnectProvider.tsx')) {
      return { url: `data:text/javascript,${encodeURIComponent(providerStandIn)}`, shortCircuit: true };
    }
    if (specifier === './parts/useModuleChat.ts') {
      return { url: `data:text/javascript,${encodeURIComponent(chatStandIn)}`, shortCircuit: true };
    }
    if (specifier === '../useAiChat.ts' && (context.parentURL ?? '').endsWith('/AiSearch.tsx')) {
      return { url: `data:text/javascript,${encodeURIComponent(noopStandIn)}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (!url.endsWith('.tsx')) {
      return nextLoad(url, context);
    }
    const source = readFileSync(fileURLToPath(url), 'utf8');
    const { code } = transformSync(source, { loader: 'tsx', jsx: 'automatic', format: 'esm' });
    return { format: 'module', source: code, shortCircuit: true };
  },
});

const { ModuleCopyContext } = await import('../ModuleCopyContext.ts');
const { AiSearch } = await import('./AiSearch.tsx');

const CONNECTED = {
  status: 'connected',
  account: 'tensorpass',
  providerName: 'TensorPass',
  model: 'quick',
  reads: { image: false, pdf: false },
} as ConnectionState;

const CLIENT = {
  state: CONNECTED,
  webAccounts: ['tensorpass'],
  signedInAccounts: ['tensorpass'],
  walletConnected: false,
  walletRoute: { kind: 'install', browser: 'chrome', url: 'https://tensorpass.app/wallet' },
  localAccess: 'unknown',
  subscribe: () => () => undefined,
  onLocalAccess: () => () => undefined,
  planAccess: () => null,
};

function renderSearch(refusal: WalletFailureCode, locale: Locale = 'en'): string {
  const moduleMessages = builtInModuleMessages[locale];
  const webMessages = builtInWebMessages[locale];
  searchTest.connect = {
    client: CLIENT,
    state: CONNECTED,
    locale,
    messages: builtInMessages[locale],
    moduleMessages,
    webMessages,
    failureMessages: builtInFailureMessages[locale],
    isPickerOpen: false,
    openPicker: () => undefined,
    closePicker: () => undefined,
  };
  searchTest.chat = {
    turns: [{ question: 'A calm book', answer: '', tools: [], failed: true }],
    busy: false,
    error: 'The free answers of this week are used.',
    refusal,
    pendingQuestion: null,
    draft: '',
    dictation: null,
    names: {},
    linkAllowed: () => false,
    ask: () => undefined,
    reset: () => undefined,
    retry: () => undefined,
    stop: () => undefined,
  };
  return renderToStaticMarkup(createElement(ModuleCopyContext.Provider, {
    value: { locale, moduleMessages },
    children: createElement(AiSearch, { system: 'You answer about books.' }),
  }));
}

function plainText(html: string): string {
  return html.replaceAll(/<[^>]*>/g, ' ').replaceAll('&#x27;', '\'').replaceAll(/\s+/g, ' ').trim();
}

test('a TensorPass account whose week of free answers is used sees the weekly limit copy in the search bar', () => {
  const text = plainText(renderSearch('free_week_used', 'en'));
  assert.ok(text.includes(builtInWebMessages.en.plan.weekTitle), `expected weekly title, got: ${text}`);
  assert.ok(text.includes(builtInWebMessages.en.plan.weekText));
  assert.ok(!text.includes(builtInWebMessages.en.plan.title));

  const heText = plainText(renderSearch('free_week_used', 'he'));
  assert.ok(heText.includes(builtInWebMessages.he.plan.weekTitle));
  assert.ok(heText.includes(builtInWebMessages.he.plan.weekText));
});

test('a TensorPass account with no plan sees the no-plan offer in the search bar', () => {
  const text = plainText(renderSearch('plan_inactive', 'en'));
  assert.ok(text.includes(builtInWebMessages.en.plan.title));
  assert.ok(text.includes(builtInWebMessages.en.plan.text));
  assert.ok(!text.includes(builtInWebMessages.en.plan.weekTitle));
});
