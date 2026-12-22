// Back and Forward give a page back from the browser's back/forward cache with the memory it was left with. The chat
// of that page goes on with the conversation as the pages after it left it: it shows the questions they asked, and
// nothing of a conversation New chat forgot there. A played wallet answers each chat with the count of the questions
// it was sent, so an answer shows the conversation the model read. Playwright turns that cache off, and its headless
// shell has no tabs, so these tests run in Chromium's own headless mode with the cache on.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

test.use({ channel: 'chromium', launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] } });

async function playWallet(page: Page) {
  await page.addInitScript(() => {
    window.addEventListener('pageshow', ({ persisted }) => Object.assign(window, { givenBack: persisted }));
    const request = async (method: string, params: { messages: { role: string; content: string }[] },
      onEvent: (event: unknown) => void, signal: AbortSignal) => {
      if (method !== 'chat') {
        return { connected: true, providerName: 'Claude', model: 'claude-test' };
      }
      const asked = params.messages.filter((message) => message.role === 'user');
      const text = `You asked ${asked.length} questions.`;
      onEvent({ kind: 'text', delta: text });
      if (asked.at(-1)?.content === 'A long story') {
        await new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
      }
      return { message: { role: 'assistant', content: text }, finishReason: 'stop', model: 'claude-test' };
    };
    const onLink = () => () => undefined;
    Object.assign(window, { aiwallet: { isAIWallet: true, host: 'extension', onLink, request } });
  });
}

async function ask(page: Page | Locator, question: string, answer: string) {
  await page.getByRole('textbox', { name: 'Ask a question' }).fill(question);
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.aic-answer').last()).toHaveText(answer);
}

const givenBack = (page: Page) => page.evaluate(() => (window as { givenBack?: boolean }).givenBack);

test('Back and Forward give pages that show the questions asked on the others', async ({ page }) => {
  await playWallet(page);
  await page.goto('/?module=inline&page=1');
  await ask(page, 'A calm book', 'You asked 1 questions.');
  await page.goto('/?module=inline&page=2');
  await ask(page, 'A funny book', 'You asked 2 questions.');
  await page.goBack({ waitUntil: 'commit' });
  const questions = page.locator('.aic-question');
  await expect(questions).toHaveText([/A calm book$/, /A funny book$/]);
  expect(await givenBack(page)).toBe(true);
  await ask(page, 'A long book', 'You asked 3 questions.');
  await page.goForward({ waitUntil: 'commit' });
  await expect(questions).toHaveText([/A calm book$/, /A funny book$/, /A long book$/]);
  expect(await givenBack(page)).toBe(true);
});

test('New chat stays forgotten on the page Back gives, and on the next one', async ({ page }) => {
  await playWallet(page);
  await page.goto('/?module=inline&page=1');
  await ask(page, 'A private question', 'You asked 1 questions.');
  await page.goto('/?module=inline&page=2');
  await expect(page.locator('.aic-question')).toHaveCount(1);
  await page.getByRole('button', { name: 'New chat' }).click();
  await page.goBack({ waitUntil: 'commit' });
  await expect(page.locator('.aic-question')).toHaveCount(0);
  expect(await givenBack(page)).toBe(true);
  await page.goto('/?module=inline&page=3');
  await ask(page, 'A calm book', 'You asked 1 questions.');
});

test('a question whose answer still ran as the visitor went Back is there, stopped', async ({ page }) => {
  await playWallet(page);
  await page.goto('/?module=inline&page=1');
  await ask(page, 'A calm book', 'You asked 1 questions.');
  await page.goto('/?module=inline&page=2');
  await ask(page, 'A long story', 'You asked 2 questions.');
  await page.goBack({ waitUntil: 'commit' });
  await expect(page.locator('.aic-question')).toHaveText([/A calm book$/, /A long story$/]);
  expect(await givenBack(page)).toBe(true);
  await ask(page, 'A funny book', 'You asked 2 questions.');
});

test('the popup left open tells the site of no second opening on the page Back gives', async ({ page }) => {
  await playWallet(page);
  await page.goto('/elements.html?page=1');
  const popup = page.locator('aiconnect-chat[variant="popup"]');
  await popup.locator('.aic-fab').click();
  await ask(popup, 'A calm book', 'You asked 1 questions.');
  await popup.evaluate((element) => element.addEventListener('aiconnect-toggle', () => {
    element.setAttribute('data-toggled', '');
  }));
  await page.goto('/elements.html?page=2');
  await ask(popup, 'A funny book', 'You asked 2 questions.');
  await page.goBack({ waitUntil: 'commit' });
  await expect(popup.locator('.aic-question')).toHaveText([/A calm book$/, /A funny book$/]);
  expect(await givenBack(page)).toBe(true);
  await expect(popup).toHaveAttribute('open', '');
  await expect(popup).not.toHaveAttribute('data-toggled');
});
