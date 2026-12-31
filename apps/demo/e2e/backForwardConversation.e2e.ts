// The conversation follows the visitor through the browser's Back and Forward. The visitor asks on a page, goes to the
// next page of the site and asks more there, then presses Back: Chromium gives the first page back from its
// back/forward cache, frozen as it was, with the older conversation in memory. On main at e87f595, 31 December 2026,
// that page wrote the older conversation over the newer one as the visitor asked there or left it, so the questions of
// the next page were lost. A played wallet answers each chat with the count of the questions it read, as in
// keptConversation.e2e.ts, so an answer shows which conversation the model got. Playwright turns the cache off, so
// these tests run in Chromium's own headless mode with it on. Each step checks that the page came back from the cache
// (`givenBack`), since a page that loads again reads the tab's conversation on main too.

import { expect, test } from '@playwright/test';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import {
  asVisitorBrowser, BILLING_PAGE, CORS, playFreeAnswers, playGateway, signedIn, SITE_KEY,
} from './playedGateway.ts';

test.use({ channel: 'chromium', launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] } });

// playWallet plays a wallet that answers with the count of the questions it read. Its answer to `held` streams its
// first words and then runs until the page stops it, as the wallet's request ends once the page aborts it.
async function playWallet(page: Page, held = '') {
  await page.addInitScript((heldQuestion) => {
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: async (method: string, params: { messages: { role: string; content: unknown }[] },
          onEvent?: (event: unknown) => void, signal?: AbortSignal) => {
          if (method === 'status' || method === 'connect') {
            return { connected: true, providerName: 'Claude', model: 'claude-test' };
          }
          if (method !== 'chat') {
            return {};
          }
          const asked = params.messages.filter((message) => message.role === 'user');
          onEvent?.({ kind: 'start', providerName: 'Claude', model: 'claude-test' });
          if (asked.at(-1)?.content === heldQuestion) {
            onEvent?.({ kind: 'text', delta: 'Here are three calm books.' });
            return new Promise((_answered, failed) => signal?.addEventListener('abort', () => failed(signal.reason)));
          }
          const text = `You asked ${asked.length} questions.`;
          onEvent?.({ kind: 'text', delta: text });
          return { message: { role: 'assistant', content: text }, finishReason: 'stop', model: 'claude-test' };
        },
      },
    });
  }, held);
}

// noteGivenBack marks each page the back/forward cache gives back, for `goBack` and `goForward`. A page that goes loses
// the mark.
const noteGivenBack = (page: Page) => page.addInitScript(() => {
  addEventListener('pagehide', () => Object.assign(window, { givenBack: false }));
  addEventListener('pageshow', ({ persisted }) => Object.assign(window, { givenBack: persisted }));
});

const givenBack = (page: Page) => page.evaluate(() => (window as { givenBack?: boolean }).givenBack);

// goBack and goForward go Back or Forward and wait until the browser gives the page back from its back/forward cache,
// which fires no load event.
async function goBack(page: Page) {
  await page.goBack({ waitUntil: 'commit' });
  await expect.poll(() => givenBack(page)).toBe(true);
}

async function goForward(page: Page) {
  await page.goForward({ waitUntil: 'commit' });
  await expect.poll(() => givenBack(page)).toBe(true);
}

async function ask(chat: Locator, question: string, answer: string) {
  await chat.getByRole('textbox', { name: 'Ask a question' }).fill(question);
  await chat.getByRole('button', { name: 'Send' }).click();
  await expect(chat.locator('.aic-answer').last()).toHaveText(answer);
}

// asked turns each question into the pattern of the question a chat shows, which ends with its text.
const asked = (...questions: string[]) => questions.map(
  (question) => new RegExp(`${question.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));

test('a question asked on the next page stays after Back and Forward, and each page given back goes on with it',
  async ({ page }) => {
    await playWallet(page);
    await noteGivenBack(page);
    const chat = page.locator('body');
    const questions = page.locator('.aic-question');
    await page.goto('/?module=inline');
    await ask(chat, 'A calm book for tonight', 'You asked 1 questions.');
    await page.goto('/?module=inline&shelf=2');
    await expect(questions).toHaveText(asked('A calm book for tonight'));
    await ask(chat, 'And one more?', 'You asked 2 questions.');

    await goBack(page);
    await expect(questions).toHaveText(asked('A calm book for tonight', 'And one more?'));
    await ask(chat, 'A third one?', 'You asked 3 questions.');

    await goForward(page);
    await expect(questions).toHaveText(asked('A calm book for tonight', 'And one more?', 'A third one?'));
    await ask(chat, 'And a fourth?', 'You asked 4 questions.');
    await page.reload();
    await expect(questions).toHaveText(
      asked('A calm book for tonight', 'And one more?', 'A third one?', 'And a fourth?'));
  });

test('New chat on the next page leaves the page Back gives back empty', async ({ page }) => {
  await playWallet(page);
  await noteGivenBack(page);
  const chat = page.locator('body');
  const questions = page.locator('.aic-question');
  await page.goto('/?module=inline');
  await ask(chat, 'A calm book for tonight', 'You asked 1 questions.');
  await page.goto('/?module=inline&shelf=2');
  await expect(questions).toHaveText(asked('A calm book for tonight'));
  await page.getByRole('button', { name: 'New chat' }).click();
  await expect(questions).toHaveCount(0);

  await goBack(page);
  await expect(questions).toHaveCount(0);
  await ask(chat, 'A funny book', 'You asked 1 questions.');
  await page.reload();
  await expect(questions).toHaveText(asked('A funny book'));
});

test('an answer still running as the visitor left stops once Back gives the page back', async ({ page }) => {
  await playWallet(page, 'A calm book for tonight');
  await noteGivenBack(page);
  const chat = page.locator('body');
  const questions = page.locator('.aic-question');
  await page.goto('/?module=inline');
  await chat.getByRole('textbox', { name: 'Ask a question' }).fill('A calm book for tonight');
  await chat.getByRole('button', { name: 'Send' }).click();
  await expect(chat.locator('.aic-answer')).toHaveText(['Here are three calm books.']);
  await expect(chat.getByRole('button', { name: 'Stop' })).toBeVisible();
  // The next page shows the question stopped with the words written so far, which no model reads.
  await page.goto('/?module=inline&shelf=2');
  await expect(questions).toHaveText(asked('A calm book for tonight'));
  await ask(chat, 'And one more?', 'You asked 1 questions.');

  await goBack(page);
  await expect(questions).toHaveText(asked('A calm book for tonight', 'And one more?'));
  await expect(chat.getByRole('button', { name: 'Stop' })).toHaveCount(0);
  await ask(chat, 'A third one?', 'You asked 2 questions.');
  await page.reload();
  await expect(questions).toHaveText(asked('A calm book for tonight', 'And one more?', 'A third one?'));
});

test('the Web Components chat given back by Back keeps the question asked on the next page', async ({ page }) => {
  await playWallet(page);
  await noteGivenBack(page);
  const inline = page.locator('aiconnect-chat[variant="inline"]');
  const questions = inline.locator('.aic-question');
  await page.goto('/elements.html');
  await ask(inline, 'A calm book for tonight', 'You asked 1 questions.');
  await page.goto('/elements.html?shelf=2');
  await expect(questions).toHaveText(asked('A calm book for tonight'));
  await ask(inline, 'And one more?', 'You asked 2 questions.');

  await goBack(page);
  await expect(questions).toHaveText(asked('A calm book for tonight', 'And one more?'));
  await ask(inline, 'A third one?', 'You asked 3 questions.');
  await page.reload();
  await expect(questions).toHaveText(asked('A calm book for tonight', 'And one more?', 'A third one?'));
});

// The checkout is a page of another site, which keeps nothing under the chat's key, so the page goes on as it was.
test('a page Back gives back from checkout reads the plan and answers the question that waited once', async ({
  page, context,
}) => {
  const plan = { active: false };
  await playGateway(context, plan);
  await signedIn(page);
  await noteGivenBack(page);
  await page.goto(`/?module=inline&siteKey=${SITE_KEY}`);
  await page.getByRole('textbox', { name: 'Ask a question' }).fill('A calm book');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.aic-plan-offer .aic-plan-price')).toHaveCount(3);
  let sent = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/v1/chat/completions')) {
      sent += 1;
    }
  });

  await page.goto(BILLING_PAGE);
  plan.active = true;
  await goBack(page);
  await expect(page.locator('.aic-answer')).toHaveText('Try Piranesi.');
  await expect(page.locator('.aic-plan-offer')).toHaveCount(0);
  await expect(page.locator('.aic-question')).toHaveCount(1);
  expect(sent).toBe(1);
});

// playOpenRouter plays OpenRouter's sign in, key exchange, model catalog and chat, as signOutLeftovers.e2e.ts does,
// and its chat answers with the count of the questions it read. The list it returns holds the questions of each
// request.
async function playOpenRouter(context: BrowserContext): Promise<string[][]> {
  const chats: string[][] = [];
  await context.route('https://openrouter.ai/auth**', (route) => {
    const back = new URL(new URL(route.request().url()).searchParams.get('callback_url')!);
    back.search = '?code=played';
    return route.fulfill({ contentType: 'text/html',
      body: `<script>location.replace(${JSON.stringify(back)})</script>` });
  });
  await context.route('https://openrouter.ai/api/v1/**', (route) => {
    const url = route.request().url();
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: CORS });
    }
    if (url.endsWith('/auth/keys')) {
      return route.fulfill({ headers: CORS, json: { key: 'key-A' } });
    }
    if (!url.endsWith('/chat/completions')) {
      return route.fulfill({ headers: CORS, json: { data: { architecture: { input_modalities: ['text'] } } } });
    }
    const { messages } = route.request().postDataJSON() as { messages: { role: string; content: string }[] };
    const questions = messages.filter(({ role }) => role === 'user').map(({ content }) => content);
    chats.push(questions);
    const answer = { choices: [{ delta: { content: `You asked ${questions.length} questions.` },
      finish_reason: 'stop' }] };
    return route.fulfill({ headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: `data: ${JSON.stringify(answer)}\n\ndata: [DONE]\n\n` });
  });
  return chats;
}

test.describe('with TensorPass\'s free answers', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) '
      + 'Chrome/143.0.0.0 Safari/537.36',
  });

  test('a page Back gives back while a question waited for a sign in shows what the account answered since',
    async ({ page, context }) => {
      const chats = await playOpenRouter(context);
      await playFreeAnswers(context, { left: 1, answer: 'You asked 1 questions.' });
      await asVisitorBrowser(page);
      await noteGivenBack(page);
      const inline = page.locator('.aic-inline');
      const questions = inline.locator('.aic-question');
      await page.goto(`/?module=inline&siteKey=${SITE_KEY}`);
      await ask(inline, 'A calm book for tonight', 'You asked 1 questions.');
      // The free answers are used, so the next question waits for a sign in.
      await inline.getByRole('textbox', { name: 'Ask a question' }).fill('And one more?');
      await inline.getByRole('button', { name: 'Send' }).click();
      await expect(questions.last()).toHaveText(/And one more\?$/);
      await expect(inline.getByRole('button', { name: 'Continue with OpenRouter' }).first()).toBeVisible();

      // The visitor signs in on the next page, which goes on with the conversation, and asks there.
      await page.goto(`/?module=inline&siteKey=${SITE_KEY}&shelf=2`);
      await expect(questions).toHaveText(asked('A calm book for tonight'));
      const opened = page.waitForEvent('popup');
      await inline.getByRole('button', { name: 'Continue with OpenRouter' }).first().click();
      const popup = await opened;
      if (!popup.isClosed()) {
        await popup.waitForEvent('close');
      }
      await expect(inline.locator('.aic-account')).toContainText('Answers with OpenRouter');
      await ask(inline, 'A funny book', 'You asked 2 questions.');

      await goBack(page);
      await expect(inline.locator('.aic-account')).toContainText('Answers with OpenRouter');
      await expect(questions).toHaveText(asked('A calm book for tonight', 'A funny book'));
      await ask(inline, 'A third one?', 'You asked 3 questions.');
      expect(chats.at(-1)).toEqual(['A calm book for tonight', 'A funny book', 'A third one?']);
    });
});
