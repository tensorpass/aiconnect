// With the keyboard open on a phone, the window reaches below the visual viewport a covering chat sits on, and Safari
// on an iPhone shows the page through its bars there. A chat that covers the screen paints that hidden part in its own
// colour. A site's popup that ends higher up, as #697 allows, paints nothing below it, so the page it leaves visible
// keeps showing. A test browser has no keyboard: a smaller --aic-viewport-height on the chat plays one, as a visual
// viewport of 500 px on a screen of 844 px, so the hidden part runs from y = 500 to the bottom. No real iPhone runs
// these tests.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const PHONE = { width: 390, height: 844 };
// The page behind the chat, in one colour no module uses. The cover lets clicks through to the page.
const PAGE = '0,0,255';
const COVER = `body::after {
  content: ''; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none; background: rgb(${PAGE});
}`;

// The colour of one pixel of the screen, as a screenshot shows it.
async function pixel(page: Page, y: number): Promise<string> {
  const shot = await page.screenshot({ clip: { x: PHONE.width / 2, y, width: 1, height: 1 } });
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = new OffscreenCanvas(1, 1).getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].join(',');
  }, shot.toString('base64'));
}

// Opens the module over a page of one colour, then plays the keyboard once the opening animation has ended.
async function openWithKeyboard(page: Page, module: string, opener: string): Promise<Locator> {
  await page.setViewportSize(PHONE);
  await page.goto(`/?module=${module}`);
  await page.addStyleTag({ content: COVER });
  await page.locator(opener).click();
  const layer = page.locator(`.aic-${module}`);
  await expect(layer).toBeVisible();
  await layer.evaluate(async (box: HTMLElement) => {
    await Promise.all(box.getAnimations().map((animation) => animation.finished));
    box.style.setProperty('--aic-viewport-height', '500px');
  });
  return layer;
}

const colourOf = (layer: Locator) => layer.evaluate((box) => (
  getComputedStyle(box).backgroundColor.match(/\d+/g)!.slice(0, 3).join(',')
));

for (const [module, opener] of [['popup', '.aic-fab'], ['panel', '.aic-launcher'], ['page', '.aic-launcher']]) {
  test(`with the keyboard open, the ${module} paints the part of the screen the keyboard hides`, async ({ page }) => {
    const layer = await openWithKeyboard(page, module, opener);
    const chat = await colourOf(layer);
    expect(chat).not.toBe(PAGE);
    expect(await pixel(page, 700)).toBe(chat);
    expect(await pixel(page, 840)).toBe(chat);
  });
}

// A site styles its popup with its own class and makes it 300 px tall, above the keyboard.
test('with the keyboard open, a site popup shorter than the visible part leaves the page below it', async ({
  page,
}) => {
  const layer = await openWithKeyboard(page, 'popup', '.aic-fab');
  await page.addStyleTag({ content: '.site-popup { height: 300px; }' });
  await layer.evaluate((box) => box.classList.add('site-popup'));
  await expect(layer).toHaveCSS('height', '300px');
  expect(await pixel(page, 400)).toBe(PAGE);
  expect(await pixel(page, 700)).toBe(PAGE);
});
