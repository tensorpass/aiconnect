// A question asked before the visitor's AI is connected waits for the connection, and a second question stays in
// the question box with Send held until the first one goes out, so it never takes the first one's place. A reload
// while it waits brings the question back in the box as a draft. A played wallet holds its connect until the test
// approves it, as the wallet's window does while the visitor reads it.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

interface Played {
  messages: { content: unknown }[];
}

interface PlayedWindow extends Window {
  approve: () => void;
  asked: string[];
}

// The wallet of each page the test opens, which answers each chat with the next of `answers`.
async function playWallet(page: Page, answers: string[]): Promise<void> {
  await page.addInitScript((texts) => {
    const link = { connected: true, providerName: 'Claude', model: 'claude-test' };
    const asked: string[] = [];
    let approve: () => void = () => undefined;
    const approved = new Promise((resolve) => {
      approve = () => resolve(link);
    });
    Object.assign(window, {
      asked,
      approve: () => approve(),
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: async (method: string, params: Played, onEvent?: (event: unknown) => void) => {
          if (method === 'status') {
            return { connected: false };
          }
          if (method === 'connect') {
            return approved;
          }
          if (method !== 'chat') {
            return {};
          }
          asked.push(JSON.stringify(params.messages.at(-1)?.content));
          const content = texts[asked.length - 1];
          onEvent?.({ kind: 'start', providerName: 'Claude', model: 'claude-test' });
          onEvent?.({ kind: 'text', delta: content });
          return { message: { role: 'assistant', content }, finishReason: 'stop', model: 'claude-test' };
        },
      },
    });
  }, answers);
}

test('a second question before the connection stays in the box until the first one is answered', async ({ page }) => {
  await playWallet(page, ['The first answer.', 'The second answer.']);
  await page.goto('/?module=inline');
  const field = page.locator('.aic-field-input');
  const send = page.getByRole('button', { name: 'Send' });
  const questions = page.locator('.aic-question');
  await field.fill('hello');
  await field.press('Enter');
  await expect(questions).toHaveText('Your question: hello');

  await field.fill('hi');
  await expect(send).toBeDisabled();
  await field.press('Enter');
  await expect(questions).toHaveText('Your question: hello');
  await expect(field).toHaveValue('hi');

  await page.evaluate(() => (window as unknown as PlayedWindow).approve());
  await expect(page.locator('.aic-answer')).toHaveText('The first answer.');
  await expect(field).toHaveValue('hi');
  await send.click();
  await expect(questions).toHaveText(['Your question: hello', 'Your question: hi']);
  await expect(page.locator('.aic-answer')).toHaveText(['The first answer.', 'The second answer.']);
  const asked = await page.evaluate(() => (window as unknown as PlayedWindow).asked);
  expect(asked).toHaveLength(2);
  expect(asked[0]).toContain('hello');
  expect(asked[1]).toContain('hi');
});

test('a reload while the wallet\'s window waits brings the question back in the box as a draft', async ({ page }) => {
  await playWallet(page, ['The first answer.']);
  await page.goto('/?module=inline');
  const field = page.locator('.aic-field-input');
  const questions = page.locator('.aic-question');
  await field.fill('hello');
  await field.press('Enter');
  await expect(questions).toHaveText('Your question: hello');

  await page.reload();
  await expect(field).toHaveValue('hello');
  await expect(questions).toHaveCount(0);
  await field.press('Enter');
  await expect(questions).toHaveText('Your question: hello');
  await page.evaluate(() => (window as unknown as PlayedWindow).approve());
  await expect(page.locator('.aic-answer')).toHaveText('The first answer.');
  expect(await page.evaluate(() => (window as unknown as PlayedWindow).asked)).toHaveLength(1);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Connect your AI' })).toBeVisible();
  await expect(field).toHaveValue('');
});
