// The demo's Chat hook mode on a failed turn: a pre-tool failure marks the turn omitted from
// history and offers Try again to drop and re-send it, keeps the marker when a new question
// follows instead, and leaves post-tool failures unmarked with their tool results in history.

import { expect, test } from '@playwright/test';
import type { BrowserContext, Page, Route } from '@playwright/test';
import { CORS } from './playedGateway.ts';

interface ChatCall {
  messages: Array<{ role: string; content?: unknown }>;
}

type ChatReply =
  | { status: 500; message: string }
  | { status: 200; events: unknown[] };

const stream = (events: unknown[]) =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n';

const signInPage = (back: string) =>
  `<!doctype html><title>Sign in</title><script>location.replace(${JSON.stringify(back)});</script>`;

const textEvents = (text: string) => [
  { model: 'played/model', choices: [{ delta: { content: text } }] },
  { choices: [{ delta: {}, finish_reason: 'stop' }] },
];

const SEARCH_CALL = [{
  choices: [{
    delta: {
      tool_calls: [{ index: 0, id: 'call_1', function: { name: 'search_books', arguments: '{"mood":"calm"}' } }],
    },
    finish_reason: 'tool_calls',
  }],
}];

async function fulfillChat(route: Route, chats: ChatCall[], reply: (index: number) => ChatReply) {
  if (route.request().method() === 'OPTIONS') {
    await route.fulfill({ status: 204, headers: CORS });
    return;
  }
  const body = route.request().postDataJSON() as ChatCall;
  const index = chats.push(body) - 1;
  const next = reply(index);
  if (next.status === 500) {
    await route.fulfill({ status: 500, headers: CORS, json: { error: { message: next.message } } });
    return;
  }
  await route.fulfill({
    status: 200,
    headers: { ...CORS, 'content-type': 'text/event-stream' },
    body: stream(next.events),
  });
}

async function playOpenRouter(context: BrowserContext, reply: (index: number) => ChatReply): Promise<ChatCall[]> {
  const chats: ChatCall[] = [];
  await context.route('https://openrouter.ai/auth**', async (route) => {
    const url = new URL(route.request().url());
    const back = new URL(url.searchParams.get('callback_url')!);
    back.search = '?code=c1';
    await route.fulfill({ contentType: 'text/html', body: signInPage(back.toString()) });
  });
  await context.route('https://openrouter.ai/api/v1/auth/keys', (route) => (route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ headers: CORS, json: { key: 'sk-or-v1-played' } })));
  await context.route('https://openrouter.ai/api/v1/models/**', (route) => route.fulfill({
    headers: CORS,
    json: { data: { id: 'openrouter/auto', architecture: { input_modalities: ['text', 'image'] } } },
  }));
  await context.route('https://openrouter.ai/api/v1/chat/completions', (route) => fulfillChat(route, chats, reply));
  return chats;
}

async function connectOpenRouter(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect your AI' }).click();
  const dialog = page.getByRole('dialog', { name: 'Connect your AI' });
  const popup = page.waitForEvent('popup');
  await dialog.getByRole('button', { name: 'Sign in with OpenRouter' }).click();
  await (await popup).waitForEvent('close');
  await expect(page.getByText('Connected with OpenRouter (openrouter/auto)')).toBeVisible();
}

async function ask(page: Page, question: string) {
  await page.getByPlaceholder('A calm book for tonight').fill(question);
  await page.getByRole('button', { name: 'Ask' }).click();
}

test('pre-tool failure shows omitted notice, and Try again drops it and keeps history', async ({ page, context }) => {
  const chats = await playOpenRouter(context, (index) => {
    if (index === 0) {
      return { status: 500, message: 'Provider down' };
    }
    if (index === 1) {
      return { status: 200, events: textEvents('Nice to meet you, Sanjay.') };
    }
    return { status: 200, events: textEvents('Your name is Sanjay.') };
  });
  await connectOpenRouter(page);
  await ask(page, 'My name is Sanjay.');

  await expect(page.locator('.turn')).toHaveCount(1);
  await expect(page.locator('.turn .failed')).toContainText(/omitted from conversation history/i);
  await expect(page.locator('.error')).toBeVisible();
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();

  await retry.click();
  await expect(page.locator('.turn')).toHaveCount(1);
  await expect(page.locator('.turn .failed')).toHaveCount(0);
  await expect(page.locator('.answer')).toHaveText('Nice to meet you, Sanjay.');

  await ask(page, 'What is my name?');
  await expect(page.locator('.answer').last()).toHaveText('Your name is Sanjay.');
  expect(JSON.stringify(chats[2].messages)).toContain('My name is Sanjay.');
  expect(JSON.stringify(chats[2].messages)).toContain('Nice to meet you, Sanjay.');
});

test('a follow-up question after a pre-tool failure keeps the failed notice on that turn', async ({
  page, context,
}) => {
  await playOpenRouter(context, (index) => (index === 0
    ? { status: 500, message: 'Provider down' }
    : { status: 200, events: textEvents('I do not know your name.') }));
  await connectOpenRouter(page);
  await ask(page, 'My name is Sanjay.');

  await expect(page.locator('.turn .failed')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();

  await ask(page, 'What is my name?');
  await expect(page.locator('.answer').last()).toHaveText('I do not know your name.');
  await expect(page.locator('.turn')).toHaveCount(2);
  await expect(page.locator('.turn').first().locator('.failed')).toBeVisible();
  await expect(page.locator('.error')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
});

test('a post-tool failure keeps tool results in history without marking the turn omitted', async ({
  page, context,
}) => {
  const chats = await playOpenRouter(context, (index) => {
    if (index === 0) {
      return { status: 200, events: SEARCH_CALL };
    }
    if (index === 1) {
      return { status: 500, message: 'Provider down' };
    }
    return { status: 200, events: textEvents('I found Piranesi.') };
  });
  await connectOpenRouter(page);
  await ask(page, 'Find a calm book.');

  await expect(page.locator('.tool')).toContainText('search_books({"mood":"calm"})');
  await expect(page.locator('.error')).toBeVisible();
  await expect(page.locator('.turn .failed')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);

  await ask(page, 'Which book did you find?');
  await expect(page.locator('.answer').last()).toHaveText('I found Piranesi.');
  expect(chats[2].messages.map((message) => message.role)).toEqual(['system', 'user', 'assistant', 'tool', 'user']);
});
