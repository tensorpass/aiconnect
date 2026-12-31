// In the React modules the chat is part of the page, so a site's own rule for `header` or `footer`, often a dark bar
// fixed at the top, reached the chat's title bar, the bar of the connect window and the foot of the search bar. Each
// stays in its place, under the site's bar, on its own background and with its own words' colour.

import { expect, test } from '@playwright/test';

const SITE_STYLES = 'header, footer { position: fixed; top: 0; z-index: 1000; background: #0e2134; color: #fff; } '
  + 'h2 { color: #fff; }';
const CLEAR = 'rgba(0, 0, 0, 0)';

test('a site\'s own style for header leaves the chat\'s title bar in the chat', async ({ page }) => {
  await page.goto('/?module=inline');
  await page.addStyleTag({ content: SITE_STYLES });
  const bar = page.locator('.aic-head');
  await expect(bar).toHaveCSS('position', 'static');
  await expect(bar).toHaveCSS('z-index', 'auto');
  await expect(bar).toHaveCSS('background-color', CLEAR);
});

test('a site\'s own style for header leaves the bar of the connect window in the window', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect your AI' }).click();
  const title = page.getByRole('heading', { name: 'Connect your AI' });
  const ink = await title.evaluate((element) => getComputedStyle(element).color);
  await page.addStyleTag({ content: SITE_STYLES });
  const bar = page.locator('.aic-header');
  await expect(bar).toHaveCSS('position', 'static');
  await expect(bar).toHaveCSS('background-color', CLEAR);
  await expect(title).toHaveCSS('color', ink);
});

test('a site\'s own style for footer leaves the foot of the search bar under its answer', async ({ page }) => {
  await page.addInitScript(() => {
    const link = { connected: true, providerName: 'Test AI', model: 'test-model' };
    const answer = { message: { role: 'assistant', content: 'At nine.' }, finishReason: 'stop', model: 'test-model' };
    Object.assign(window, { aiwallet: {
      isAIWallet: true,
      host: 'extension',
      onLink: () => () => undefined,
      request: async (method: string, _params: unknown, onEvent?: (event: unknown) => void) => {
        if (method !== 'chat') {
          return link;
        }
        onEvent?.({ kind: 'text', delta: 'At nine.' });
        return answer;
      },
    } });
  });
  await page.goto('/?module=search');
  await page.getByRole('searchbox', { name: 'Ask this site' }).fill('When?');
  await page.keyboard.press('Enter');
  await expect(page.locator('.aic-answer', { hasText: 'At nine.' })).toBeVisible();
  const foot = page.locator('.aic-search-foot');
  await expect(foot).toBeVisible();
  await page.addStyleTag({ content: SITE_STYLES });
  await expect(foot).toHaveCSS('position', 'static');
  await expect(foot).toHaveCSS('background-color', CLEAR);
});
