// Every chat keeps its conversation, which follows the visitor from page to page. A reload stands for the next page
// of a site whose every link loads a page. A played wallet answers each chat with the count of the
// questions it was sent, so an answer after the reload shows the model read the conversation of the page before. The
// popup the visitor left open opens again on a wide screen and stays closed on a phone, where it would cover the
// page, New chat forgets the conversation, and two chats of one page each keep their own. A page the visitor leaves
// while its answer runs keeps that question for the next page, and a failure the wallet names keeps none. A
// conversation too long for the tab comes back with a line that says its start is gone.

import { devices, expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const IPHONE = devices['iPhone 15'];

// `words` follow the count in each answer.
async function playWallet(page: Page, words = '') {
  await page.addInitScript((after) => {
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: async (method: string, params: { messages: { role: string }[] },
          onEvent?: (event: unknown) => void) => {
          if (method === 'status' || method === 'connect') {
            return { connected: true, providerName: 'Claude', model: 'claude-test' };
          }
          if (method !== 'chat') {
            return {};
          }
          const asked = params.messages.filter((message) => message.role === 'user').length;
          const text = `You asked ${asked} questions.${after}`;
          onEvent?.({ kind: 'start', providerName: 'Claude', model: 'claude-test' });
          onEvent?.({ kind: 'text', delta: text });
          return { message: { role: 'assistant', content: text }, finishReason: 'stop', model: 'claude-test' };
        },
      },
    });
  }, words);
}

// A played wallet whose answer streams its first words and then never ends, as an answer the page goes in the middle
// of. The demo's wallet is a page object and not a request the browser holds, so nothing of the browser's own
// cancels it: the reload ends the page, and `pagehide` keeps the answer as stopped, as it does for the browser's own
// cancellation in chatRun.ts.
async function playUnfinishedWallet(page: Page) {
  await page.addInitScript(() => {
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: async (method: string, _params: unknown, onEvent?: (event: unknown) => void) => {
          if (method === 'status' || method === 'connect') {
            return { connected: true, providerName: 'Claude', model: 'claude-test' };
          }
          if (method !== 'chat') {
            return {};
          }
          onEvent?.({ kind: 'start', providerName: 'Claude', model: 'claude-test' });
          onEvent?.({ kind: 'text', delta: 'Here are three calm books.' });
          return new Promise(() => undefined);
        },
      },
    });
  });
}

// A played wallet that fails its answer on `beforeunload`, the order a browser cancels a request in as the page goes:
// the failure reaches the chat before `pagehide`, and it carries the code a web account's cut stream gives
// (openAiCompatibleSession.ts, brokenStream), so the next page keeps the question only if the page-leave case holds.
async function playCancelledWallet(page: Page) {
  await page.addInitScript(() => {
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: (method: string, _params: unknown, onEvent?: (event: unknown) => void) => {
          if (method === 'status' || method === 'connect') {
            return Promise.resolve({ connected: true, providerName: 'Claude', model: 'claude-test' });
          }
          if (method !== 'chat') {
            return Promise.resolve({});
          }
          onEvent?.({ kind: 'start', providerName: 'Claude', model: 'claude-test' });
          onEvent?.({ kind: 'text', delta: 'Here are three calm books.' });
          return new Promise((_kept, failed) => {
            window.addEventListener('beforeunload', () => failed(Object.assign(new Error('The stream was cut.'),
              { code: 'answer_interrupted', status: 520 })), { once: true });
          });
        },
      },
    });
  });
}

// A played wallet that refuses the answer with the code of an account with no credit left, which the module names
// (failures.ts of the core), as a wallet answers a visitor whose month's budget is spent.
async function playRefusingWallet(page: Page) {
  await page.addInitScript(() => {
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: async (method: string) => {
          if (method === 'status' || method === 'connect') {
            return { connected: true, providerName: 'Claude', model: 'claude-test' };
          }
          throw Object.assign(new Error('The account has no credit left.'), { code: 'account_no_credit' });
        },
      },
    });
  });
}

async function ask(chat: Locator, question: string, answer: string) {
  const field = chat.getByRole('textbox', { name: 'Ask a question' });
  await field.fill(question);
  // The send button sends on a computer and on a phone, where Return adds a line.
  await chat.getByRole('button', { name: 'Send' }).click();
  await expect(chat.locator('.aic-answer').last()).toHaveText(answer);
}

test('the popup takes its conversation back after a reload, open as the visitor left it', async ({ page }) => {
  await playWallet(page);
  await page.goto('/?module=popup');
  await page.locator('.aic-fab').click();
  await ask(page.locator('body'), 'A calm book for tonight', 'You asked 1 questions.');
  await page.reload();
  await expect(page.locator('.aic-question')).toHaveText([/A calm book for tonight$/]);
  await expect(page.getByRole('textbox', { name: 'Ask a question' })).toBeVisible();
  await ask(page.locator('body'), 'And one more?', 'You asked 2 questions.');
});

test('New chat forgets the kept conversation, and the next page starts empty', async ({ page }) => {
  await playWallet(page);
  await page.goto('/?module=inline');
  await ask(page.locator('body'), 'A calm book for tonight', 'You asked 1 questions.');
  await page.getByRole('button', { name: 'New chat' }).click();
  await page.reload();
  await ask(page.locator('body'), 'A funny book', 'You asked 1 questions.');
  await expect(page.locator('.aic-question')).toHaveText([/A funny book$/]);
});

test('a conversation too long for the tab comes back with a line that says its start is gone, until New chat',
  async ({ page }) => {
    // The tab keeps an answer twice, in its turn and in the message the model reads, so three of these fit and four
    // do not. The pages a site's tools return, which the tab keeps twice too, reach that size with short answers.
    await playWallet(page, ` ${'Piranesi is calm. '.repeat(8_000)}`);
    const start = page.getByText('The start of this conversation is no longer available.');
    const askNext = async (question: string, count: number) => {
      await page.getByRole('textbox', { name: 'Ask a question' }).fill(question);
      await page.getByRole('button', { name: 'Send' }).click();
      await expect(page.locator('.aic-answer').last()).toContainText(`You asked ${count} questions.`);
      await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(0);
    };
    await page.goto('/?module=inline');
    await askNext('First book?', 1);
    await askNext('Second book?', 2);
    await askNext('Third book?', 3);
    await page.reload();
    await expect(page.locator('.aic-question')).toHaveText([/First book\?$/, /Second book\?$/, /Third book\?$/]);
    await expect(start).toHaveCount(0);
    await askNext('Fourth book?', 4);
    await expect(start).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.aic-question')).toHaveText([/Second book\?$/, /Third book\?$/, /Fourth book\?$/]);
    await expect(page.locator('.aic-turn').first()).toContainText(/^The start of this conversation is no longer/);
    await expect(start).toHaveCount(1);
    await page.getByRole('button', { name: 'New chat' }).click();
    await expect(start).toHaveCount(0);
  });

test('a question the page leaves with its answer running is kept, and the next page shows it', async ({ page }) => {
  await playUnfinishedWallet(page);
  await page.goto('/?module=inline');
  const chat = page.locator('body');
  await chat.getByRole('textbox', { name: 'Ask a question' }).fill('A calm book for tonight');
  await chat.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.aic-answer').last()).toContainText('Here are three calm books.');
  await page.reload();
  await expect(page.locator('.aic-question')).toHaveText([/A calm book for tonight$/]);
  await expect(page.locator('.aic-answer')).toHaveText([/Here are three calm books\./]);
});

test('an answer the browser cancelled as the page went keeps the question, with the code a web account gives',
  async ({ page }) => {
    await playCancelledWallet(page);
    await page.goto('/?module=inline');
    const chat = page.locator('body');
    await chat.getByRole('textbox', { name: 'Ask a question' }).fill('A calm book for tonight');
    await chat.getByRole('button', { name: 'Send' }).click();
    await expect(page.locator('.aic-answer').last()).toContainText('Here are three calm books.');
    await page.reload();
    await expect(page.locator('.aic-question')).toHaveText([/A calm book for tonight$/]);
    await expect(page.locator('.aic-answer')).toHaveText([/Here are three calm books\./]);
  });

test('an answer the wallet refused keeps no question on the next page', async ({ page }) => {
  await playRefusingWallet(page);
  await page.goto('/?module=inline');
  const chat = page.locator('body');
  await chat.getByRole('textbox', { name: 'Ask a question' }).fill('A calm book for tonight');
  await chat.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.aic-error')).toBeVisible();
  await expect(page.locator('.aic-question')).toHaveText([/A calm book for tonight$/]);
  await page.reload();
  await expect(page.locator('.aic-question')).toHaveCount(0);
});

test('the search bar starts empty on the next page', async ({ page }) => {
  await playWallet(page);
  await page.goto('/?module=search');
  const field = page.locator('.aic-search-input');
  await field.fill('A calm book for tonight');
  await field.press('Enter');
  await expect(page.locator('.aic-answer')).toHaveText('You asked 1 questions.');
  await page.reload();
  await expect(page.locator('.aic-search-input')).toBeVisible();
  await expect(page.locator('.aic-answer')).toHaveCount(0);
});

test('the Web Components popup takes its conversation back after a reload', async ({ page }) => {
  await playWallet(page);
  await page.goto('/elements.html');
  const popup = page.locator('aiconnect-chat[variant="popup"]');
  await popup.locator('.aic-fab').click();
  await ask(popup, 'A calm book for tonight', 'You asked 1 questions.');
  await page.reload();
  await expect(popup).toHaveAttribute('open', '');
  await expect(popup.locator('.aic-question')).toHaveText([/A calm book for tonight$/]);
});

test('the inline chat and the popup of one page, with the same instructions, each keep their own conversation',
  async ({ page }) => {
    await playWallet(page);
    await page.goto('/elements.html');
    const inline = page.locator('aiconnect-chat[variant="inline"]');
    const popup = page.locator('aiconnect-chat[variant="popup"]');
    await ask(inline, 'A calm book for tonight', 'You asked 1 questions.');
    await popup.locator('.aic-fab').click();
    await ask(popup, 'Something funny', 'You asked 1 questions.');
    await page.reload();
    await expect(inline.locator('.aic-question')).toHaveText([/A calm book for tonight$/]);
    await expect(popup.locator('.aic-question')).toHaveText([/Something funny$/]);
  });

test.describe('on an iPhone', () => {
  // Phones are emulated in Chromium, whatever browser the device list names.
  test.use({
    userAgent: IPHONE.userAgent, viewport: IPHONE.viewport, deviceScaleFactor: IPHONE.deviceScaleFactor,
    isMobile: IPHONE.isMobile, hasTouch: IPHONE.hasTouch,
  });

  test('the popup stays closed on the next page, with the conversation there once opened', async ({ page }) => {
    await playWallet(page);
    await page.goto('/?module=popup');
    await page.locator('.aic-fab').tap();
    await ask(page.locator('body'), 'A calm book for tonight', 'You asked 1 questions.');
    await page.reload();
    await expect(page.locator('.aic-fab')).toHaveAttribute('aria-expanded', 'false');
    await page.locator('.aic-fab').tap();
    await expect(page.locator('.aic-question')).toHaveText([/A calm book for tonight$/]);
  });
});
