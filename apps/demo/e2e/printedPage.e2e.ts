// A page printed with a chat on it prints as if the chat were not there: the floating button, the popup, the side
// panel and the full page chat are fixed over the page, so on paper they cover the text under them.

import { expect, test } from '@playwright/test';

test('a printed page leaves out the floating button and the open popup', async ({ page }) => {
  await page.goto('/?module=popup');
  const button = page.locator('.aic-fab');
  await expect(button).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(button).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await button.click();
  await expect(page.locator('.aic-popup')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.aic-popup')).toBeHidden();
});

test('a printed page leaves out the open full page chat and its button', async ({ page }) => {
  await page.goto('/?module=page');
  const button = page.locator('.aic-launcher');
  await button.click();
  await expect(page.locator('.aic-page')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.aic-page')).toBeHidden();
  await expect(button).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await expect(page.locator('.aic-page')).toBeVisible();
});
