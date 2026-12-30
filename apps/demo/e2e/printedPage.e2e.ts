// A page printed with a chat on it prints as if the chat were not there: the floating button, the popup and the
// side panel are fixed over the page, so on paper they cover the text under them.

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
