// The keyboard of a touch screen wider than a phone, such as a tablet or an unfolded phone, where the panel and the
// popup sit beside the page. The keyboard leaves 205 of the screen's 537 pixels visible, at 332 pixels from the top
// of the page's viewport, as Safari does on an unfolded iPhone Duo. The module keeps its header and its question
// box in that part, and takes its place again once the keyboard closes. A pinch, which shrinks the visual viewport
// too, leaves the module in its place, and so does a computer. The keyboard of a phone held sideways leaves a part too
// short for the module, which then stays in its place, so the browser can scroll to its question box.
// Playwright opens no keyboard, so the test plays the visual viewport the keyboard leaves.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const SCREEN = { width: 951, height: 537 };
const KEYBOARD = { offsetTop: 332, height: 205 };

const lines = (count: number) => Array.from({ length: count }, (_, line) => `Line ${line}`).join('\n');

const FORMS = [
  { form: 'panel', opener: '.aic-launcher', layer: '.aic-panel' },
  { form: 'popup', opener: '.aic-fab', layer: '.aic-popup' },
];

interface VisiblePart {
  offsetTop: number;
  height: number;
  scale?: number;
}

async function playViewport(page: Page, screen: typeof SCREEN) {
  await page.addInitScript(({ height }) => {
    const viewport = Object.assign(new EventTarget(), { offsetTop: 0, offsetLeft: 0, height, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true });
  }, screen);
}

async function showPart(page: Page, part: VisiblePart) {
  await page.evaluate((next) => {
    const viewport = window.visualViewport!;
    Object.assign(viewport, next);
    viewport.dispatchEvent(new Event('resize'));
  }, part);
}

async function openModule(page: Page, form: string, opener: string, { screen = SCREEN, settings = '' } = {}) {
  await playViewport(page, screen);
  await page.goto(`/?module=${form}${settings}`);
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

test.describe('a question of several lines on a touch screen of 951 pixels', () => {
  test.use({ viewport: SCREEN, hasTouch: true, isMobile: true });

  for (const { form, opener, layer } of FORMS) {
    test(`the ${form} keeps a long question and its Send button above the keyboard`, async ({ page }) => {
      await openModule(page, form, opener);
      await showPart(page, KEYBOARD);
      const field = page.locator(layer).getByRole('textbox');
      await field.fill(lines(12));
      const box = (await page.locator(`${layer} .aic-field`).boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(KEYBOARD.offsetTop + KEYBOARD.height);
      await expect(field).toHaveCSS('overflow-y', 'auto');
    });

    test(`a question written before the keyboard opens scrolls in the ${form}`, async ({ page }) => {
      await openModule(page, form, opener);
      const field = page.locator(layer).getByRole('textbox');
      await field.fill(lines(5));
      const before = (await field.boundingBox())!.height;
      await expect(field).toHaveCSS('overflow-y', 'hidden');
      await showPart(page, KEYBOARD);
      expect((await field.boundingBox())!.height).toBeLessThan(before);
      await expect(field).toHaveCSS('overflow-y', 'auto');
      // The visitor writes at the end of the text, which stays in view.
      expect(await field.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThan(1);
      await showPart(page, { offsetTop: 0, height: SCREEN.height });
      expect((await field.boundingBox())!.height).toBe(before);
      await expect(field).toHaveCSS('overflow-y', 'hidden');
    });

    // The header, the file and the question box are taller together than the part the keyboard leaves.
    test(`the ${form} keeps its place when a file leaves no room above the keyboard`, async ({ page }) => {
      await openModule(page, form, opener, { settings: '&attachments=1' });
      const module = page.locator(layer);
      const before = await module.boundingBox();
      await showPart(page, KEYBOARD);
      expect(await module.boundingBox()).not.toEqual(before);
      await module.locator('input[type=file]').first()
        .setInputFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('A note') });
      await expect(module.locator('.aic-chips')).toBeVisible();
      await expect.poll(() => module.boundingBox()).toEqual(before);
      await module.getByRole('textbox').fill(lines(12));
      const send = (await module.locator('.aic-send').boundingBox())!;
      expect(send.y + send.height).toBeLessThanOrEqual(before!.y + before!.height);
    });

    test(`the ${form} keeps a long question above the keyboard under a status bar`, async ({ page }) => {
      const session = await page.context().newCDPSession(page);
      await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 24 } });
      await openModule(page, form, opener);
      await showPart(page, KEYBOARD);
      await page.locator(layer).getByRole('textbox').fill(lines(12));
      const box = (await page.locator(`${layer} .aic-field`).boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(KEYBOARD.offsetTop + KEYBOARD.height);
      expect((await page.locator(layer).boundingBox())!.y).toBe(KEYBOARD.offsetTop);
    });
  }
});

// Safari on an iPhone 18 Pro held sideways with its tab bar shown.
test.describe('on a phone held sideways', () => {
  const PHONE = { width: 874, height: 292 };
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  for (const { form, opener, layer } of FORMS) {
    test(`the ${form} keeps its height when the keyboard leaves 4 pixels visible`, async ({ page }) => {
      await openModule(page, form, opener, { screen: PHONE });
      const before = await page.locator(layer).boundingBox();
      await showPart(page, { offsetTop: 138, height: 4 });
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
