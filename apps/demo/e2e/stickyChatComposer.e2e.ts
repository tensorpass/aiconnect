// The demo's chat keeps the ask field in reach while its conversation grows below it.

import { expect, test } from '@playwright/test';

const ANSWER = 'A thoughtful recommendation for a quiet evening. '.repeat(18);

test('the ask field stays at the top while the conversation scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.addInitScript((answer: string) => {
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
          onEvent?.({ kind: 'text', delta: answer });
          return { message: { role: 'assistant', content: answer }, finishReason: 'stop', model: 'claude-test' };
        },
      },
    });
  }, ANSWER);

  await page.goto('/');
  await expect(page.locator('.status')).toContainText('Connected with Claude');

  for (let index = 1; index <= 6; index += 1) {
    await page.getByPlaceholder('A calm book for tonight').fill(`Question ${index}`);
    await page.getByRole('button', { name: 'Ask' }).click();
    await expect(page.locator('.answer').last()).toHaveText(ANSWER);
  }

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const top = await page.locator('main form').evaluate((form) => form.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(0);
  expect(top).toBeLessThanOrEqual(1);
});
