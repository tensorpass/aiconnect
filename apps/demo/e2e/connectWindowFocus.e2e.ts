// The connect window as a keyboard reaches it. It is a modal window, so Tab and Shift and Tab go round its own
// controls and never reach the page behind its backdrop, Shift and Tab included from the card itself, which
// takes the focus on open. Closed by Escape or by its close button, it gives the focus back to the button that
// opened it, so the visitor goes on from where they were.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { pressTab } from './keyboard.ts';

const PRESSES = 8;

async function openWindow(page: Page) {
  await page.goto('/');
  const opener = page.getByRole('button', { name: 'Connect your AI' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Connect your AI' });
  await expect(dialog).toBeVisible();
  return { opener, dialog };
}

// Whether the focused element is inside the connect window's card.
function focusInCard(page: Page) {
  return page.evaluate(() => Boolean(document.activeElement?.closest('.aic-card')));
}

test('Tab and Shift and Tab go round the connect window and never leave it', async ({ page }) => {
  await openWindow(page);
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let press = 0; press < PRESSES; press += 1) {
      await pressTab(page, key === 'Shift+Tab');
      expect(await focusInCard(page), `${key} ${press + 1}`).toBe(true);
    }
  }
});

test('Shift and Tab from the card, which takes the focus on open, goes to its last control', async ({ page }) => {
  const { dialog } = await openWindow(page);
  await pressTab(page, true);
  await expect(dialog.getByRole('button', { name: 'How it works' })).toBeFocused();
});

test('Escape and the close button give the focus back to the button that opened the window', async ({ page }) => {
  const { opener, dialog } = await openWindow(page);
  await pressTab(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});
