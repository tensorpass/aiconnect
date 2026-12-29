// The sides of the safe area. A phone held sideways gives a page with viewport-fit=cover 62 pixels on the left and
// on the right that lie under its camera and its rounded corners. The controls of the side panel, the popup, its
// floating button and the full page mode stay out of them, in both reading directions. A screen without such sides
// keeps the panel at the edge and the popup 20 pixels from it.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const SIDE = 62;

const FORMS = [
  { form: 'panel', opener: '.aic-launcher', layer: '.aic-panel' },
  { form: 'popup', opener: '.aic-fab', layer: '.aic-popup' },
  { form: 'page', opener: '.aic-launcher', layer: '.aic-page' },
];

// The insets a phone held sideways reports, through Chromium's own emulation.
async function setSides(page: Page, side: number) {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: side, right: side, bottom: 20 } });
}

// The least distance from a control to the left and to the right edge of the screen.
async function sidesOf(controls: Locator) {
  return controls.evaluateAll((nodes) => {
    const boxes = nodes.map((node) => node.getBoundingClientRect()).filter(({ width }) => width > 0);
    return {
      left: Math.min(...boxes.map(({ left }) => left)),
      right: Math.min(...boxes.map(({ right }) => window.innerWidth - right)),
    };
  });
}

async function openModule(page: Page, form: string, opener: string, lang: string) {
  await page.goto(`/?module=${form}&lang=${lang}`);
  await page.locator(opener).click();
  // The entrance moves the module, so its place is read once the animations ended.
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter(({ effect }) => effect?.getComputedTiming().iterations !== Infinity).map(({ finished }) => finished)));
}

test.describe('on a phone held sideways', () => {
  test.use({ viewport: { width: 740, height: 600 } });

  for (const lang of ['en', 'he']) {
    for (const { form, opener, layer } of FORMS) {
      test(`the controls of the ${form} stay in the safe area in ${lang}`, async ({ page }) => {
        await setSides(page, SIDE);
        await openModule(page, form, opener, lang);
        await expect(page.locator(layer)).toBeVisible();
        const { left, right } = await sidesOf(page.locator(`${layer} :is(button, textarea, a), .aic-fab`));
        expect(left).toBeGreaterThanOrEqual(SIDE);
        expect(right).toBeGreaterThanOrEqual(SIDE);
      });
    }

    test(`a popup wider than the screen stays between the unsafe sides in ${lang}`, async ({ page }) => {
      await setSides(page, SIDE);
      await openModule(page, 'popup', '.aic-fab', lang);
      await page.addStyleTag({ content: '.aic-popup { --aic-popup-width: 2000px; }' });
      expect(await sidesOf(page.locator('.aic-popup'))).toEqual({ left: SIDE, right: SIDE });
    });
  }
});

// A screen up to 640 pixels wide, where the panel and the popup take the whole screen with paddings of their own.
test.describe('on a small phone held sideways', () => {
  test.use({ viewport: { width: 600, height: 338 } });

  for (const lang of ['en', 'he']) {
    for (const { form, opener, layer } of FORMS.filter(({ form }) => form !== 'page')) {
      test(`the controls of the ${form} that covers the screen stay in the safe area in ${lang}`, async ({ page }) => {
        await setSides(page, SIDE);
        await openModule(page, form, opener, lang);
        expect((await page.locator(layer).boundingBox())!.width).toBe(600);
        const { left, right } = await sidesOf(page.locator(`${layer} :is(button, textarea, a)`));
        expect(left).toBeGreaterThanOrEqual(SIDE);
        expect(right).toBeGreaterThanOrEqual(SIDE);
      });
    }
  }
});

test('a screen with no unsafe side keeps the panel at the edge and the popup 20 pixels from it', async ({ page }) => {
  await openModule(page, 'panel', '.aic-launcher', 'en');
  expect((await sidesOf(page.locator('.aic-panel'))).right).toBe(0);
  expect((await page.locator('.aic-panel').boundingBox())!.width).toBe(420);
  await openModule(page, 'popup', '.aic-fab', 'en');
  expect((await sidesOf(page.locator('.aic-popup'))).right).toBe(20);
  expect((await sidesOf(page.locator('.aic-fab'))).right).toBe(20);
});
