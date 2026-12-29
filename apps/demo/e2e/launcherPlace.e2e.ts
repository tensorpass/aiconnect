// The popup's floating button where the site puts it, with --aic-launcher-side and --aic-launcher-bottom: the button
// moves, on the left in Hebrew, and the popup opens over it and stays inside the window. With neither token set, both
// keep their place 20px from the corner. On a phone the open popup covers the screen wherever the button stands.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const WINDOW = { width: 1000, height: 600 };
const MOVED = ':root { --aic-launcher-side: 40px; --aic-launcher-bottom: 88px; }';

// The distance from each edge of the window, read once the opening animation has ended.
const gaps = (part: Locator) => part.evaluate(async (box) => {
  await Promise.all(box.getAnimations().map((animation) => animation.finished));
  const { left, top, right, bottom } = box.getBoundingClientRect();
  return {
    left: Math.round(left), top: Math.round(top),
    right: Math.round(window.innerWidth - right), bottom: Math.round(window.innerHeight - bottom),
  };
});

async function openPopup(page: Page, path: string, css: string) {
  await page.goto(path);
  await page.addStyleTag({ content: css });
  const button = page.locator('.aic-fab');
  const closed = await gaps(button);
  await button.click();
  const popup = page.locator('.aic-popup');
  await expect(popup).toBeVisible();
  return { button: closed, popup: await gaps(popup) };
}

for (const { name, css, side, bottom } of [
  { name: 'a site that sets no place', css: ':root {}', side: 20, bottom: 20 },
  { name: 'a site that moves the button', css: MOVED, side: 40, bottom: 88 },
]) {
  for (const path of ['/?module=popup', '/?module=popup&lang=he', '/elements.html']) {
    test(`${name} gets the popup over the button, inside the window, on ${path}`, async ({ page }) => {
      await page.setViewportSize(WINDOW);
      const { button, popup } = await openPopup(page, path, css);
      const edge = path.includes('lang=he') ? 'left' : 'right';
      expect({ side: button[edge], bottom: button.bottom }).toEqual({ side, bottom });
      expect({ side: popup[edge], bottom: popup.bottom, top: popup.top })
        .toEqual({ side, bottom: bottom + 64, top: 26 });
    });
  }
}

test('a popup far from the edge of a narrow window keeps its other edge inside it', async ({ page }) => {
  await page.setViewportSize({ width: 660, height: 600 });
  const { popup } = await openPopup(page, '/?module=popup', ':root { --aic-launcher-side: 300px; }');
  expect({ left: popup.left, right: popup.right }).toEqual({ left: 12, right: 300 });
});

test('on a phone the button moves and the open popup still covers the screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const { button, popup } = await openPopup(page, '/?module=popup', MOVED);
  expect({ right: button.right, bottom: button.bottom }).toEqual({ right: 40, bottom: 88 });
  expect(popup).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
});
