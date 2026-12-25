// The page behind the side panel and the popup. On a phone of 360 pixels, where they take the whole screen,
// the page holds its scroll against a site's scrollBy and a touch swipe over the module's header, the module
// sits on the visual viewport and the focus goes to the module, so the keyboard stays closed until the
// visitor taps the question box. Closing gives the page back its scroll and its position. On a screen 820
// pixels wide the page beside the module still scrolls and the focus goes to the question box. The window
// is 600 pixels tall there, since the bookshop fits a taller one without scrolling. With the elements script
// beside the React modules, a popup of the script and the React panel share the page's hold, so closing the
// panel first leaves the page held under the popup until the popup closes.

import { expect } from '@playwright/test';
import { test } from './mobileTest.ts';
import type { Locator, Page } from '@playwright/test';

const FORMS = [
  { form: 'panel', opener: '.aic-launcher', layer: '.aic-panel' },
  { form: 'popup', opener: '.aic-fab', layer: '.aic-popup' },
];

// The page's scroll position once the browser has run two frames, so a scroll event and the scroll the
// lock answers it with have both landed.
function settledScrollY(page: Page) {
  return page.evaluate(() => new Promise<number>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(window.scrollY)));
  }));
}

// Waits for the page's web fonts, which load once the page is first laid out. Until they land, the page
// grows by about 30 pixels, the browser's scroll anchoring moves the scroll position by a pixel, and the
// header's buttons move, so a click on one of them retries and Playwright's retry scrolls it into view.
function settledLayout(page: Page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
  });
}

async function scrollPageBy(page: Page, y: number) {
  await page.evaluate((distance) => window.scrollBy(0, distance), y);
  return settledScrollY(page);
}

// A finger drawn 300 pixels up over the module's header, through Chromium's own touch gestures.
async function swipeOver(page: Page, target: Locator) {
  const box = await target.boundingBox();
  const session = await page.context().newCDPSession(page);
  await session.send('Input.synthesizeScrollGesture', {
    x: Math.round(box!.x + box!.width / 2), y: Math.round(box!.y + box!.height / 2), yDistance: -300,
    gestureSourceType: 'touch', speed: 1200,
  });
  await session.detach();
  return settledScrollY(page);
}

function rootStyle(page: Page) {
  return page.evaluate(() => {
    const { overflow, overscrollBehavior } = document.documentElement.style;
    return { overflow, overscrollBehavior };
  });
}

test.describe('on a phone of 360 pixels', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'The touch swipe uses Chromium DevTools.');
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, mobileEmulation: true });

  for (const { form, opener, layer } of FORMS) {
    test(`the ${form} holds the page behind it, and closing gives the page back`, async ({ page }) => {
      await page.goto(`/?module=${form}`);
      await scrollPageBy(page, 60);
      await page.locator(opener).click();
      const module = page.locator(layer);
      await expect(module).toBeVisible();
      await expect(module).toBeFocused();
      const held = await settledScrollY(page);
      expect(await rootStyle(page)).toEqual({ overflow: 'hidden', overscrollBehavior: 'none' });
      expect(await module.evaluate((node) => node.style.getPropertyValue('--aic-viewport-height')))
        .toBe(`${await page.evaluate(() => window.visualViewport!.height)}px`);

      expect(await scrollPageBy(page, 300)).toBe(held);
      expect(await swipeOver(page, module.locator('.aic-head'))).toBe(held);

      await module.getByRole('button', { name: 'Close' }).click();
      await expect(module).toBeHidden();
      expect(await settledScrollY(page)).toBe(held);
      expect(await rootStyle(page)).toEqual({ overflow: '', overscrollBehavior: '' });
      expect(await module.evaluate((node) => node.style.getPropertyValue('--aic-viewport-height'))).toBe('');
      expect(await scrollPageBy(page, 300)).toBeGreaterThan(held);
    });
  }
});

test.describe('on a screen of 820 pixels', () => {
  test.use({ viewport: { width: 820, height: 600 } });

  for (const { form, opener, layer } of FORMS) {
    test(`the page beside the ${form} still scrolls`, async ({ page }) => {
      await page.goto(`/?module=${form}`);
      await page.locator(opener).click();
      await expect(page.locator(layer)).toBeVisible();
      await expect(page.getByRole('textbox', { name: 'Ask a question' })).toBeFocused();
      expect(await rootStyle(page)).toEqual({ overflow: '', overscrollBehavior: '' });
      const before = await settledScrollY(page);
      expect(await scrollPageBy(page, 300)).toBeGreaterThan(before);
    });
  }
});

// The React package of the playground and the elements script each carry their own copy of the lock, and the
// visitor closes the React panel before the elements popup opened over it. Both copies share the page's hold.
test.describe('on a phone of 360 pixels with the elements script beside the React modules', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, mobileEmulation: true });

  test('the page stays held until the module closed last closes, though it opened last', async ({ page }) => {
    await page.goto('/?module=panel');
    await page.evaluate(() => {
      const popup = document.createElement('aiconnect-chat');
      popup.setAttribute('variant', 'popup');
      document.body.append(popup);
      const script = document.createElement('script');
      script.src = '/aiconnect-elements.js';
      document.head.append(script);
    });
    const panel = page.locator('.aic-panel');
    const popup = page.locator('aiconnect-chat .aic-popup');
    // The position the lock must give back is read once the elements script drew its button and the page
    // stopped moving under its fonts.
    await expect(page.locator('aiconnect-chat .aic-fab')).toBeVisible();
    await settledLayout(page);
    const held = await scrollPageBy(page, 60);
    await page.locator('.aic-launcher').click();
    await expect(panel).toBeVisible();
    // The panel covers the popup's button, so the click is sent to the button itself.
    await page.locator('aiconnect-chat .aic-fab').dispatchEvent('click');
    await expect(popup).toBeVisible();

    await panel.getByRole('button', { name: 'Close' }).dispatchEvent('click');
    await expect(panel).toBeHidden();
    expect(await rootStyle(page)).toEqual({ overflow: 'hidden', overscrollBehavior: 'none' });
    expect(await scrollPageBy(page, 300)).toBe(held);

    await popup.getByRole('button', { name: 'Close' }).click();
    await expect(popup).toBeHidden();
    expect(await rootStyle(page)).toEqual({ overflow: '', overscrollBehavior: '' });
    expect(await settledScrollY(page)).toBe(held);
    expect(await scrollPageBy(page, 300)).toBeGreaterThan(held);
  });
});
