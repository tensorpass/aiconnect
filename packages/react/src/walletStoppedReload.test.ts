// Regression coverage for #1781: wallet-side Stop (`answer_stopped`) across reload.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  ChatMessage, ChatRequest, ChatResponse, ProviderSession, ToolCall, ToolSource,
} from '@tensorpass/aiconnect';
import type { PreparedAttachment } from '@tensorpass/aiconnect/attachments';
import { builtInFailureMessages } from './messages.ts';
import { SAVED_CONVERSATION_LIMIT, conversationKey } from './savedConversation.ts';
import type { UseAiChatOptions } from './useAiChat.ts';
import {
  answer, cells, connect, runCleanups, useAiChat as hookChat, useModuleCells as moduleCells,
} from './chatHook.testing.ts';

const BOOKS = 'You answer about books.';
const SHOP = conversationKey({ variant: 'hook', system: BOOKS });
const ORDER: ToolCall = { id: 'o1', name: 'place_order', arguments: { title: 'Piranesi' } };
const COVER: PreparedAttachment = {
  name: 'cover.png',
  size: 48_000,
  kind: 'image',
  part: { type: 'image', url: 'data:image/webp;base64,UklGR1781' },
  bytes: 9_000,
};

function openTab(t: { after: (cleanup: () => void) => void }): Map<string, string> {
  const values = new Map<string, string>();
  const sessionStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
  Object.assign(globalThis, { window: { sessionStorage, addEventListener() {}, removeEventListener() {} } });
  t.after(() => {
    runCleanups();
    Reflect.deleteProperty(globalThis, 'window');
  });
  return values;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function render(options: UseAiChatOptions) {
  runCleanups();
  cells.cursor = 0;
  cells.effects = [];
  const result = moduleCells(options);
  for (const effect of cells.effects) {
    const cleanup = effect();
    if (typeof cleanup === 'function') {
      cells.cleanups.push(cleanup as () => void);
    }
  }
  return result;
}

const walletError = (code?: string, detail = 'raw-wallet-error') => (
  code ? Object.assign(new Error(detail), { code }) : new Error(detail)
);

async function mount(
  session: ProviderSession,
  options: UseAiChatOptions,
  locale: 'en' | 'fr' = 'en',
  link: Parameters<typeof connect>[1] = {},
) {
  runCleanups();
  connect(session, link);
  const context = cells.context as { client: { walletHost?: string }; failureMessages: unknown };
  context.client.walletHost = 'extension';
  context.failureMessages = builtInFailureMessages[locale];
  render(options);
  await settle();
  const mounted = render(options);
  await settle();
  return mounted;
}

function preToolSession(onChat: (request: ChatRequest, count: number) => ChatResponse | Promise<ChatResponse>) {
  const requests: ChatRequest[] = [];
  const session: ProviderSession = {
    providerId: 'aiwallet',
    model: 'm',
    chat: async (request) => {
      requests.push(request);
      return onChat(request, requests.length);
    },
  };
  return { session, requests };
}

function simulatedOrderShop() {
  const requests: ChatRequest[] = [];
  let writes = 0;
  let stopAfterTool = true;
  const tools: ToolSource = {
    listTools: async () => [{ name: ORDER.name, description: 'Simulated order', inputSchema: {} }],
    callTool: async (name) => (name === ORDER.name ? JSON.stringify({ order: ++writes, title: 'Piranesi' }) : '{}'),
  };
  const session: ProviderSession = {
    providerId: 'aiwallet',
    model: 'm',
    chat: async (request) => {
      requests.push(request);
      const hasOrder = request.messages.some((m: ChatMessage) => m.role === 'tool' && m.toolCallId === ORDER.id);
      if (!hasOrder) {
        request.onText?.('Ordering.');
        return {
          message: { role: 'assistant', content: 'Ordering.', toolCalls: [ORDER] },
          finishReason: 'toolCalls',
          model: 'm',
        };
      }
      if (stopAfterTool) {
        throw walletError('answer_stopped', 'post-tool-stop-cause');
      }
      return answer(request, request.messages.at(-1)?.role === 'user' ? 'Order #1 is confirmed.' : 'Ordered Piranesi.');
    },
  };
  return {
    session,
    requests,
    options: { system: BOOKS, tools } satisfies UseAiChatOptions,
    writes: () => writes,
    allowFinish: () => {
      stopAfterTool = false;
    },
  };
}

test('pre-tool answer_stopped survives reload in active locale without cause and retries', async (t) => {
  const tab = openTab(t);
  const options: UseAiChatOptions = { system: BOOKS };
  const { session, requests } = preToolSession((request, n) => {
    if (n === 1) {
      throw walletError('answer_stopped', 'raw-secret-cause-1781');
    }
    return answer(request, 'Try Piranesi.');
  });

  const first = await mount(session, options, 'en');
  await first.chat.send('Recommend a calm book');
  const afterStop = render(options);
  await settle();
  assert.equal(afterStop.chat.failure?.code, 'answer_stopped');

  const stored = tab.get(SHOP) ?? '';
  assert.ok(stored.length > 0, 'stopped pre-tool turn should be persisted');
  assert.doesNotMatch(stored, /raw-secret-cause-1781|The answer was stopped in AI Wallet/);

  const reloaded = await mount(session, options, 'fr');
  assert.equal(requests.length, 1);
  assert.deepEqual(reloaded.chat.turns.map((turn) => turn.question), ['Recommend a calm book']);
  assert.equal(reloaded.chat.failure?.code, 'answer_stopped');
  assert.equal(reloaded.chat.failure?.cause, null);
  assert.match(reloaded.chat.failure?.text ?? '', /La réponse a été arrêtée dans AI Wallet/);

  reloaded.chat.dropFailedTurn();
  await reloaded.chat.send(reloaded.chat.turns.at(-1)!.question);
  const afterRetry = render(options);
  await settle();
  assert.equal(requests.length, 2);
  assert.equal(afterRetry.chat.failure, null);
  assert.deepEqual(afterRetry.chat.turns.map(({ question, answer: text }) => ({ question, text })), [
    { question: 'Recommend a calm book', text: 'Try Piranesi.' },
  ]);
});

test('pre-tool partial-text answer_stopped retries cleanly immediately and after reload', async (t) => {
  const tab = openTab(t);
  const options: UseAiChatOptions = { system: BOOKS };
  const immediate = preToolSession((request, n) => {
    if (n === 1) {
      request.onText?.('Partial streamed text');
      throw walletError('answer_stopped', 'partial-immediate-stop');
    }
    return answer(request, 'Clean retried answer.');
  });

  const first = await mount(immediate.session, options, 'en');
  await first.chat.send('Recommend a mystery');
  const afterStop = render(options);
  await settle();
  assert.equal(afterStop.chat.turns[0].answer, 'Partial streamed text');
  afterStop.chat.dropFailedTurn();
  await afterStop.chat.send(afterStop.chat.turns.at(-1)!.question);
  const afterImmediate = render(options);
  await settle();
  assert.equal(afterImmediate.chat.turns.length, 1);
  assert.equal(afterImmediate.chat.turns[0].answer, 'Clean retried answer.');

  tab.clear();
  const afterReloadRun = preToolSession((request, n) => {
    if (n === 1) {
      request.onText?.('Partial draft before reload');
      throw walletError('answer_stopped', 'partial-reload-stop');
    }
    return answer(request, 'Complete answer after reload.');
  });
  const second = await mount(afterReloadRun.session, options, 'en');
  await second.chat.send('Suggest a short novel');
  render(options);
  await settle();
  const reloaded = await mount(afterReloadRun.session, options, 'en');
  assert.equal(reloaded.chat.turns.length, 1);
  assert.equal(reloaded.chat.failure?.code, 'answer_stopped');
  reloaded.chat.dropFailedTurn();
  await reloaded.chat.send(reloaded.chat.turns.at(-1)!.question);
  const afterRetry = render(options);
  await settle();
  assert.equal(afterRetry.chat.turns.length, 1);
  assert.equal(afterRetry.chat.turns[0].answer, 'Complete answer after reload.');
});

test('pre-tool answer_stopped with attachments keeps live bytes and strips them on reload', async (t) => {
  const tab = openTab(t);
  const options: UseAiChatOptions = { system: BOOKS };
  const reads = { reads: { image: true, pdf: false } };

  for (const text of ['What book is this?', '']) {
    tab.clear();
    const { session, requests } = preToolSession(() => {
      throw walletError('answer_stopped', 'attachment-stop');
    });
    const first = await mount(session, options, 'en', reads);
    await first.chat.send({ text, attachments: [COVER] });
    const stopped = render(options);
    await settle();

    assert.match(JSON.stringify(requests[0].messages), /UklGR1781/);
    assert.match(stopped.chat.turns[0]?.attachments?.[0]?.part.url ?? '', /UklGR1781/);
    const stored = tab.get(SHOP) ?? '';
    assert.ok(stored.length > 0);
    assert.doesNotMatch(stored, /base64|UklGR1781/);

    const reloaded = await mount(session, options, 'en', reads);
    assert.equal(reloaded.chat.turns.length, 1);
    assert.equal(reloaded.chat.turns[0].question, text);
    assert.equal(reloaded.chat.turns[0].attachments?.[0]?.name, 'cover.png');
    assert.equal(reloaded.chat.turns[0].attachments?.[0]?.part.url, '');
    assert.equal(reloaded.chat.failure?.code, 'answer_stopped');
    assert.equal(requests.length, 1);
  }
});

test('post-tool answer_stopped survives two reloads, keeps writes at 1, and continues', async (t) => {
  const tab = openTab(t);
  const shop = simulatedOrderShop();

  const first = await mount(shop.session, shop.options, 'en');
  await first.chat.send('Order one Piranesi');
  render(shop.options);
  await settle();
  assert.equal(shop.writes(), 1);
  assert.equal(shop.requests.length, 2);
  assert.doesNotMatch(tab.get(SHOP) ?? '', /post-tool-stop-cause/);

  for (const locale of ['en', 'fr'] as const) {
    const reloaded = await mount(shop.session, shop.options, locale);
    assert.equal(shop.writes(), 1);
    assert.equal(shop.requests.length, 2);
    assert.equal(reloaded.chat.failure?.code, 'answer_stopped');
    assert.equal(reloaded.chat.turns.length, 1);
    assert.ok(reloaded.chat.turns[0].tools[0]?.result);
  }

  const ready = await mount(shop.session, shop.options, 'en');
  shop.allowFinish();
  await ready.continueTurn();
  const afterContinue = render(shop.options);
  await settle();
  assert.equal(shop.writes(), 1);
  assert.equal(shop.requests.length, 3);
  assert.equal(afterContinue.chat.failure, null);
  assert.equal(afterContinue.chat.turns.length, 1);
  assert.equal(afterContinue.chat.turns[0].answer, 'Ordering.\n\nOrdered Piranesi.');
  assert.ok(shop.requests[2].messages.some((m: ChatMessage) => m.role === 'tool' && m.toolCallId === ORDER.id));

  await afterContinue.chat.send('What was my order number?');
  const afterFollowUp = render(shop.options);
  await settle();
  assert.equal(shop.writes(), 1);
  assert.equal(afterFollowUp.chat.turns.length, 2);
  assert.equal(afterFollowUp.chat.turns[1].answer, 'Order #1 is confirmed.');
});

for (const code of ['answer_interrupted', 'wallet_stopped', 'provider_down', undefined] as const) {
  test(`non-answer_stopped failure (${code ?? 'generic'}) does not persist across reload`, async (t) => {
    openTab(t);
    const options: UseAiChatOptions = { system: BOOKS };
    const { session } = preToolSession(() => {
      throw walletError(code, `cause-${code ?? 'generic'}`);
    });
    const first = await mount(session, options, 'en');
    await first.chat.send('Test scope');
    render(options);
    await settle();
    const reloaded = await mount(session, options, 'en');
    assert.equal(reloaded.chat.turns.length, 0);
    assert.equal(reloaded.chat.failure, null);
  });
}

test('partial-text answer_stopped then reload then new question keeps partial marked stopped', async (t) => {
  openTab(t);
  const options: UseAiChatOptions = { system: BOOKS };
  const { session } = preToolSession((request, n) => {
    if (n === 1) {
      request.onText?.('Half-written draft');
      throw walletError('answer_stopped', 'partial-before-new-q');
    }
    return answer(request, 'Fresh answer.');
  });

  const first = await mount(session, options, 'en');
  await first.chat.send('First question');
  render(options);
  await settle();

  const reloaded = await mount(session, options, 'en');
  assert.equal(reloaded.chat.failure?.code, 'answer_stopped');
  await reloaded.chat.send('Second question');
  const afterNew = render(options);
  await settle();
  assert.equal(afterNew.chat.failure, null);
  assert.equal(afterNew.chat.turns.length, 2);
  assert.equal(afterNew.chat.turns[0].stopped, true);
  assert.equal(afterNew.chat.turns[1].answer, 'Fresh answer.');

  const reloadedAgain = await mount(session, options, 'en');
  assert.equal(reloadedAgain.chat.failure, null);
  assert.equal(reloadedAgain.chat.turns.length, 2);
  assert.equal(reloadedAgain.chat.turns[0].stopped, true);
  assert.equal(reloadedAgain.chat.turns[1].answer, 'Fresh answer.');
});

test('new chat clears a restored answer_stopped turn and storage', async (t) => {
  const tab = openTab(t);
  const options: UseAiChatOptions = { system: BOOKS };
  const { session } = preToolSession(() => {
    throw walletError('answer_stopped', 'reset-stop');
  });

  const first = await mount(session, options, 'en');
  await first.chat.send('Stopped question');
  render(options);
  await settle();
  assert.ok((tab.get(SHOP) ?? '').length > 0);
  const restored = await mount(session, options, 'en');
  assert.equal(restored.chat.turns.length, 1);
  assert.equal(restored.chat.failure?.code, 'answer_stopped');

  restored.chat.reset();
  const afterReset = render(options);
  await settle();
  assert.equal(afterReset.chat.turns.length, 0);
  assert.equal(afterReset.chat.failure, null);
  assert.equal(tab.size, 0);
  const reloaded = await mount(session, options, 'en');
  assert.equal(reloaded.chat.turns.length, 0);
  assert.equal(reloaded.chat.failure, null);
});

test('a signed-in account does not inherit a wallet-stopped turn', async (t) => {
  openTab(t);
  const options: UseAiChatOptions = { system: BOOKS };
  const { session } = preToolSession(() => {
    throw walletError('answer_stopped', 'account-a-stop');
  });

  const first = await mount(session, options, 'en');
  await first.chat.send('Stopped question');
  render(options);
  await settle();

  const other = await mount(session, options, 'en', { account: 'openrouter', signInId: 'si-other' });
  assert.equal(other.chat.turns.length, 0);
  assert.equal(other.chat.failure, null);
});

test('legacy format:2 storage record loads cleanly without failure', async (t) => {
  const tab = openTab(t);
  const options: UseAiChatOptions = { system: BOOKS };
  const { session } = preToolSession((request) => answer(request, 'Unused.'));
  tab.set(SHOP, JSON.stringify({
    format: 2,
    account: null,
    open: true,
    turns: [{ question: 'Old question?', answer: 'Old answer.', tools: [] }],
    exchanges: [[{ role: 'user', content: 'Old question?' }, { role: 'assistant', content: 'Old answer.' }]],
  }));
  const legacy = await mount(session, options, 'en');
  assert.equal(legacy.chat.turns.length, 1);
  assert.equal(legacy.chat.turns[0].question, 'Old question?');
  assert.equal(legacy.chat.failure, null);
});

test('storage truncation over SAVED_CONVERSATION_LIMIT never restores an orphan notice', async (t) => {
  const tab = openTab(t);
  const options: UseAiChatOptions = { system: BOOKS };

  const under = preToolSession((request) => {
    request.onText?.('x'.repeat(200));
    throw walletError('answer_stopped', 'under-limit-stop');
  });
  const control = await mount(under.session, options, 'en');
  await control.chat.send('Small stopped answer');
  render(options);
  await settle();
  const savedUnder = tab.get(SHOP) ?? '';
  assert.ok(savedUnder.length > 0 && savedUnder.length <= SAVED_CONVERSATION_LIMIT);
  const restoredControl = await mount(under.session, options, 'en');
  assert.equal(restoredControl.chat.turns.length, 1);
  assert.equal(restoredControl.chat.failure?.code, 'answer_stopped');

  tab.clear();
  const oversized = 'x'.repeat(SAVED_CONVERSATION_LIMIT + 10_000);
  const over = preToolSession((request, n) => {
    if (n === 1) {
      return answer(request, 'Earlier turn fits.');
    }
    request.onText?.(oversized);
    throw walletError('answer_stopped', 'oversized-stop');
  });
  const first = await mount(over.session, options, 'en');
  await first.chat.send('Earlier normal question');
  render(options);
  await settle();
  await first.chat.send('Huge stopped answer');
  render(options);
  await settle();
  assert.ok((tab.get(SHOP) ?? '').length <= SAVED_CONVERSATION_LIMIT);
  const reloaded = await mount(over.session, options, 'en');
  assert.equal(reloaded.chat.failure, null);
  assert.equal(reloaded.chat.turns.some((turn) => turn.question === 'Huge stopped answer'), false);
});

// A site on `useAiChat` itself, not the modules, retries a restored failed turn as the README says:
// `dropFailedTurn()`, then `send` with the turn's question and files. After a reload those files hold no data, so
// the hook asks nothing and its `error` asks the visitor to attach the file again, rather than sending an empty image.
test('a direct useAiChat retry after reload sends no file without its data and asks for it again', async (t) => {
  openTab(t);
  const options: UseAiChatOptions = { system: BOOKS };
  const { session, requests } = preToolSession(() => {
    throw walletError('answer_stopped', 'hook-retry-stop');
  });
  const renderHook = () => {
    runCleanups();
    cells.cursor = 0;
    cells.effects = [];
    const chat = hookChat(options);
    for (const effect of cells.effects) {
      const cleanup = effect();
      if (typeof cleanup === 'function') {
        cells.cleanups.push(cleanup as () => void);
      }
    }
    return chat;
  };
  const load = async () => {
    connect(session, { reads: { image: true, pdf: false } });
    renderHook();
    await settle();
    return renderHook();
  };
  await (await load()).send({ text: 'What book is this?', attachments: [COVER] });
  renderHook();
  const reloaded = await load();
  const last = reloaded.turns.at(-1);
  assert.equal(last?.failed, true);
  assert.equal(last?.attachments?.[0]?.part.url, '');

  reloaded.dropFailedTurn();
  await reloaded.send({ text: last?.question ?? '', attachments: last?.attachments ?? [] });
  const retried = renderHook();
  const images = requests.flatMap(({ messages }) => messages.flatMap(({ content }) => (
    Array.isArray(content) ? content.filter((part) => part.type === 'image') : [])));
  assert.deepEqual(images.filter((part) => part.type === 'image' && part.url === ''), []);
  assert.equal(requests.length, 1);
  assert.equal(retried.error, 'Your browser could not read cover.png. Attach it again, or choose another file.');
  assert.equal(retried.busy, false);
});
