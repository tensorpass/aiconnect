// The keyboard of a touch screen wider than a phone, such as a tablet or an unfolded phone, where the panel and the
// popup sit beside the page. The keyboard leaves 205 of the screen's 537 pixels visible, at 332 pixels from the top
// of the page's viewport, as Safari does on an unfolded iPhone Duo. The module keeps its header and its question
// box in that part, and takes its place again once the keyboard closes. A pinch, which shrinks the visual viewport
// too, leaves the module in its place, and so does a computer.
// Playwright opens no keyboard, so the test plays the visual viewport the keyboard leaves.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const SCREEN = { width: 951, height: 537 };
const KEYBOARD = { offsetTop: 332, height: 205 };

const FORMS = [
  { form: 'panel', opener: '.aic-launcher', layer: '.aic-panel' },
  { form: 'popup', opener: '.aic-fab', layer: '.aic-popup' },
];

interface VisiblePart {
  offsetTop: number;
  height: number;
  scale?: number;
}

async function playViewport(page: Page) {
  await page.addInitScript(({ height }) => {
    const viewport = Object.assign(new EventTarget(), { offsetTop: 0, offsetLeft: 0, height, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true });
  }, SCREEN);
}

async function showPart(page: Page, part: VisiblePart) {
  await page.evaluate((next) => {
    const viewport = window.visualViewport!;
    Object.assign(viewport, next);
    viewport.dispatchEvent(new Event('resize'));
  }, part);
}

async function openModule(page: Page, form: string, opener: string) {
  await playViewport(page);
  await page.goto(`/?module=${form}`);
  await page.locator(opener).click();
  // The entrance moves the module, so its place is read once the animations ended.
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter(({ effect }) => effect?.getComputedTiming().iterations !== Infinity).map(({ finished }) => finished)));
}

test.describe('on a touch screen of 951 pixels', () => {
  test.use({ viewport: SCREEN, hasTouch: true, isMobile: true });

  for (const { form, opener, layer } of FORMS) {
    test(`the ${form} keeps its header and its question box above the keyboard`, async ({ page }) => {
      await openModule(page, form, opener);
      const module = page.locator(layer);
      const before = await module.boundingBox();
      await showPart(page, KEYBOARD);
      for (const control of [module.getByRole('button', { name: 'Close' }), module.getByRole('textbox')]) {
        const box = (await control.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(KEYBOARD.offsetTop);
        expect(box.y + box.height).toBeLessThanOrEqual(KEYBOARD.offsetTop + KEYBOARD.height);
      }
      expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe('');
      await showPart(page, { offsetTop: 0, height: SCREEN.height });
      expect(await module.boundingBox()).toEqual(before);
    });

    test(`the ${form} stays in its place when the visitor pinches the page`, async ({ page }) => {
      await openModule(page, form, opener);
      const before = await page.locator(layer).boundingBox();
      await showPart(page, { offsetTop: 120, height: SCREEN.height / 2, scale: 2 });
      expect(await page.locator(layer).boundingBox()).toEqual(before);
    });
  }
});

test.describe('on a computer of 951 pixels', () => {
  test.use({ viewport: SCREEN });

  test('a panel the site starts under its own header ends at the foot of the screen', async ({ page }) => {
    await openModule(page, 'panel', '.aic-launcher');
    await page.addStyleTag({ content: '.aic-panel { top: 60px; }' });
    const { y, height } = (await page.locator('.aic-panel').boundingBox())!;
    expect([y, y + height]).toEqual([60, SCREEN.height]);
  });

  for (const { form, opener, layer } of FORMS) {
    test(`the ${form} stays in its place when the page is zoomed`, async ({ page }) => {
      await openModule(page, form, opener);
      const before = await page.locator(layer).boundingBox();
      await showPart(page, KEYBOARD);
      expect(await page.locator(layer).boundingBox()).toEqual(before);
    });
  }
});
