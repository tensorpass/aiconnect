// The search bar's query and the question box's text take the direction of their own words once a letter appears:
// in a Hebrew or Arabic module, an English query reads from the left with its question mark at its end, and a
// Hebrew query from the right. The empty field keeps the module's direction, so its placeholder reads from the
// right, and so does a field holding digits alone.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const direction = (field: Locator) => field.evaluate((input) => getComputedStyle(input).direction);

async function expectDirections(field: Locator) {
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

async function popupField(page: Page) {
  await page.locator('.aic-fab').click();
  return page.locator('.aic-field-input');
}

for (const lang of ['he', 'ar']) {
  test(`the ${lang} search bar reads an English query from the left and keeps its own direction when empty`, async ({
    page,
  }) => {
    await page.goto(`/?module=search&lang=${lang}`);
    await expectDirections(page.locator('.aic-search-input'));
  });

  test(`the ${lang} question box reads an English question from the left and keeps its own direction for digits`,
    async ({ page }) => {
      await page.goto(`/?module=popup&lang=${lang}`);
      await expectDirections(await popupField(page));
    });
}
