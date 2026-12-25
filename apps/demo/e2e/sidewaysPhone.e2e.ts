// The side panel and the popup on a phone held sideways, on a touch screen of 874 x 338 pixels (#953). They take the
// whole screen there and hold the page behind, as on an upright phone, so the conversation keeps room for an answer.
// A computer's window of the same size keeps the page usable beside them.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const SCREEN = { width: 874, height: 338 };

const FORMS = [
  { form: 'panel', opener: '.aic-launcher', layer: '.aic-panel' },
  { form: 'popup', opener: '.aic-fab', layer: '.aic-popup' },
];

type Form = (typeof FORMS)[number];

// Opens the form, and waits for the end of its entrance, which moves it.
async function openForm(page: Page, { form, opener, layer }: Form) {
  await page.goto(`/?module=${form}`);
  await page.locator(opener).click();
  await expect(page.locator(layer)).toBeVisible();
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter(({ effect }) => effect?.getComputedTiming().iterations !== Infinity).map(({ finished }) => finished)));
}

const pageIsHeld = (page: Page) => page.evaluate(() => document.documentElement.style.overflow === 'hidden');

test.describe('on a touch screen', () => {
  test.use({ viewport: SCREEN, hasTouch: true, isMobile: true });

  for (const each of FORMS) {
    test(`the ${each.form} covers the screen and holds the page until it closes`, async ({ page }) => {
      await openForm(page, each);
      expect(await page.locator(each.layer).boundingBox()).toEqual({ x: 0, y: 0, ...SCREEN });
      expect(await pageIsHeld(page)).toBe(true);
      await page.locator(each.layer).getByRole('button', { name: 'Close' }).click();
      await expect(page.locator(each.layer)).toBeHidden();
      expect(await pageIsHeld(page)).toBe(false);
    });
  }
});

test.describe('in a window on a computer', () => {
  test.use({ viewport: SCREEN });

  for (const each of FORMS) {
    test(`the ${each.form} leaves the page usable beside it`, async ({ page }) => {
      await openForm(page, each);
      const { x, width } = (await page.locator(each.layer).boundingBox())!;
      expect(x).toBeGreaterThan(SCREEN.width / 3);
      expect(width).toBeLessThan(SCREEN.width / 2);
      expect(await pageIsHeld(page)).toBe(false);
    });
  }
});
