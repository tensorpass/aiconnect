// The side panel and the popup on a phone held sideways, on a touch screen of 874 x 338 pixels (#953). They take the
// whole screen there and hold the page behind, as on an upright phone, so the conversation keeps room for an answer.
// A computer's window of the same size keeps the page usable beside them. The keyboard leaves 50 to 110 pixels
// there, which the question box takes, whole and with every line in reach, until the keyboard closes. Chromium's
// emulation has no keyboard, so a stand-in for the visual viewport shrinks as the keyboard of a phone shrinks it.
// No real iPhone runs these tests.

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

// The visual viewport of a phone, which the test shrinks and moves as the keyboard opens and closes. As in Safari on
// an iPhone, the offset of a closed keyboard stays until the page scrolls.
async function addKeyboard(page: Page) {
  await page.addInitScript(({ height }) => {
    const viewport = Object.assign(new EventTarget(), { height, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { value: viewport });
    window.addEventListener('scroll', () => {
      if (viewport.height === height && viewport.offsetTop !== 0) {
        viewport.offsetTop = 0;
        viewport.dispatchEvent(new Event('scroll'));
      }
    });
  }, SCREEN);
}

async function showViewport(page: Page, shown: { height: number; offsetTop: number }) {
  await page.evaluate((next) => {
    Object.assign(window.visualViewport!, next);
    window.visualViewport!.dispatchEvent(new Event('resize'));
  }, shown);
}

// What the keyboard leaves on two iPhones: with Safari's bar out of the way, and between that bar and the keyboard's.
const KEYBOARDS = [{ height: 110, offsetTop: 40 }, { height: 50, offsetTop: 40 }];
type Keyboard = (typeof KEYBOARDS)[number];
// Safari on an iPhone can keep the offset after the keyboard closed.
const NO_KEYBOARD = { height: SCREEN.height, offsetTop: 40 };

// The controls the visitor writes and sends with lie whole on the part of the screen the keyboard leaves.
async function expectBoxInView(page: Page, layer: string, keyboard: Keyboard) {
  for (const part of ['.aic-field', '.aic-field-input', '.aic-send']) {
    const { y, height } = (await page.locator(`${layer} ${part}`).boundingBox())!;
    expect(y, part).toBeGreaterThanOrEqual(keyboard.offsetTop);
    expect(y + height, part).toBeLessThanOrEqual(keyboard.offsetTop + keyboard.height);
  }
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

    // Safari on an iPhone scrolls a page wider than the screen under the form once the keyboard opens, and then takes
    // the taps as far from the finger as the page had moved.
    test(`the ${each.form} cuts a page wider than the screen at its edge until it closes`, async ({ page }) => {
      const pageWidth = () => page.evaluate(() => document.documentElement.scrollWidth);
      await page.goto(`/?module=${each.form}`);
      await page.addStyleTag({ content: '.shelf { width: 1000px; }' });
      const wide = await pageWidth();
      expect(wide).toBeGreaterThan(SCREEN.width);
      await page.locator(each.opener).evaluate((opener: HTMLElement) => opener.click());
      await expect(page.locator(each.layer)).toBeVisible();
      expect(await pageWidth()).toBe(SCREEN.width);
      await page.locator(each.layer).getByRole('button', { name: 'Close' }).click();
      await expect(page.locator(each.layer)).toBeHidden();
      expect(await pageWidth()).toBe(wide);
    });

    for (const keyboard of KEYBOARDS) {
      test(`the question box of the ${each.form} stays in the ${keyboard.height} pixels over the keyboard`, async ({
        page,
      }) => {
        await addKeyboard(page);
        await openForm(page, each);
        const layer = page.locator(each.layer);
        const box = layer.getByRole('textbox', { name: 'Ask a question' });
        const close = layer.getByRole('button', { name: 'Close' });
        for (const text of ['One line', 'One\ntwo\nthree\nfour\nfive\nsix\nseven\neight']) {
          await box.tap();
          await showViewport(page, keyboard);
          await expectBoxInView(page, each.layer, keyboard);
          await box.fill(text);
          await expectBoxInView(page, each.layer, keyboard);
          // The last line is in reach of a swipe inside the box.
          expect(await box.evaluate((field) => {
            field.scrollTop = field.scrollHeight;
            return field.scrollHeight - field.clientHeight - field.scrollTop;
          })).toBeLessThanOrEqual(1);
          // The box keeps its place until the keyboard is gone, so a tap on Send lands on the button.
          await box.blur();
          await expectBoxInView(page, each.layer, keyboard);
          await showViewport(page, NO_KEYBOARD);
          await expect(close).toBeInViewport({ ratio: 1 });
          expect(await layer.boundingBox()).toEqual({ x: 0, y: 0, ...SCREEN });
        }
      });
    }

    // Safari on an iPhone takes the taps where the keyboard had moved the page until the page scrolls, and the page
    // behind the form never scrolls by hand (https://bugs.webkit.org/show_bug.cgi?id=254861).
    for (const start of [0, 200]) {
      test(`the keyboard closing over the ${each.form} nudges the page at ${start}`, async ({ page }) => {
        await addKeyboard(page);
        await page.goto(`/?module=${each.form}`);
        await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), start);
        await page.locator(each.opener).evaluate((opener: HTMLElement) => opener.click());
        const layer = page.locator(each.layer);
        await expect(layer).toBeVisible();
        const from = await page.evaluate(() => window.scrollY);
        for (let time = 0; time < 2; time += 1) {
          await layer.getByRole('textbox', { name: 'Ask a question' }).focus();
          await showViewport(page, KEYBOARDS[1]);
          await showViewport(page, NO_KEYBOARD);
          await expect.poll(() => page.evaluate(() => window.visualViewport!.offsetTop)).toBe(0);
          await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(from);
          expect(await pageIsHeld(page)).toBe(true);
        }
      });
    }
  }
});

// Safari on an iPhone zooms a page wider than the screen out, and back in once the visitor writes. An iPhone held
// sideways gives the page 734 to 756 pixels, since Safari keeps it clear of the camera.
test.describe('in the width Safari leaves beside the camera', () => {
  for (const width of [734, 756]) {
    test(`the demo's page is no wider than ${width} pixels`, async ({ page }) => {
      await page.setViewportSize({ width, height: SCREEN.height });
      for (const form of ['panel', 'popup', 'inline', 'page']) {
        await page.goto(`/?module=${form}`);
        await expect(page.locator('.shelf')).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth), form).toBe(width);
      }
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
