// The Web Components page (/elements.html) as a site without React loads it: language and dark theme propagate
// to <aiconnect-chat> and <aiconnect-search>, the Hebrew search bar and popup question box follow the direction
// of the visitor's words, and Escape closes the panel and popup modules and returns focus to their launchers.

import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

const direction = (field: Locator) => field.evaluate((input) => getComputedStyle(input).direction);

async function expectHebrewDirections(field: Locator) {
  expect(await direction(field)).toBe('rtl');

  await field.fill('What is SKU-12?');
  expect(await direction(field)).toBe('ltr');

  await field.fill('מה זה SKU-12?');
  expect(await direction(field)).toBe('rtl');

  await field.fill('12');
  expect(await direction(field)).toBe('rtl');

  await field.fill('');
  expect(await direction(field)).toBe('rtl');
}

test('the Web Components search bar and popup question box follow word direction in Hebrew', async ({ page }) => {
  await page.goto('/elements.html?lang=he');
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

  const search = page.locator('aiconnect-search');
  await expect(search).toHaveAttribute('locale', 'he');
  await expectHebrewDirections(search.locator('.aic-search-input'));

  const popup = page.locator('aiconnect-chat[variant="popup"]');
  await expect(popup).toHaveAttribute('locale', 'he');
  await popup.locator('.aic-fab').click();
  await expectHebrewDirections(popup.locator('.aic-field-input'));
});

test('the dark theme query sets data-aic-theme and switches the page tokens on /elements.html', async ({ page }) => {
  await page.goto('/elements.html');
  const lightGround = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

  await page.goto('/elements.html?theme=dark');
  await expect(page.locator('html')).toHaveAttribute('data-aic-theme', 'dark');
  const darkGround = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(darkGround).not.toBe(lightGround);
});

test('Escape closes the Web Components panel and popup and returns focus to their launchers', async ({ page }) => {
  await page.goto('/elements.html');

  const panel = page.locator('aiconnect-chat[variant="panel"]');
  const panelLauncher = panel.getByRole('button', { name: 'Ask the shop' });
  await panelLauncher.click();
  const panelInput = panel.locator('.aic-field-input');
  await expect(panelInput).toBeVisible();
  await panelInput.press('Escape');
  await expect(panelInput).toBeHidden();
  await expect(panelLauncher).toBeFocused();

  const popup = page.locator('aiconnect-chat[variant="popup"]');
  const popupLauncher = popup.locator('.aic-fab');
  await popupLauncher.click();
  const popupInput = popup.locator('.aic-field-input');
  await expect(popupInput).toBeVisible();
  await popupInput.press('Escape');
  await expect(popupInput).toBeHidden();
  await expect(popupLauncher).toBeFocused();
});