// The keyboard in the side panel and the popup on a phone, where they cover the whole screen. Tab and Shift and Tab go
// round the chat and never reach the page hidden behind it, and the chat says it is modal, so a screen reader leaves
// that page out too. On a wider screen the page beside the chat stays usable, so Tab goes on to it. A chat that comes
// to cover the screen while the focus is on the page, as one open from the start, takes the focus.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const PHONE = { width: 390, height: 844 };
const COMPUTER = { width: 1280, height: 800 };
const PRESSES = 10;

const FORMS = [
  { form: 'panel', button: '.aic-launcher', layer: '.aic-panel' },
  { form: 'popup', button: '.aic-fab', layer: '.aic-popup' },
];

// A site's page with the Web Component between two buttons of its own.
async function openSite(page: Page, chat: string) {
  await page.route('/site.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">'
      + `<button>Before</button>${chat}<button>After</button><script src="/aiconnect-elements.js"></script>`,
  }));
  await page.goto('/site.html');
}

// Whether the focus is in the chat, through the shadow root of a Web Component too.
const holdsFocus = (page: Page, layer: string) => page.locator(layer).evaluate((node) => node.matches(':focus-within'));

async function expectFocusKept(page: Page, layer: string) {
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let press = 1; press <= PRESSES; press += 1) {
      await page.keyboard.press(key);
      expect(await holdsFocus(page, layer), `${key} ${press}`).toBe(true);
    }
  }
}

for (const { form, button, layer } of FORMS) {
  test(`${form}: on a phone, Tab stays in the chat, which gives the focus back to its button`, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto(`/?module=${form}&attachments`);
    await page.locator(button).click();
    await expect(page.locator(layer)).toHaveAttribute('aria-modal', 'true');
    await expectFocusKept(page, layer);
    await page.keyboard.press('Escape');
    await expect(page.locator(layer)).toBeHidden();
    await expect(page.locator(button)).toBeFocused();
  });

  test(`${form}: the Web Component keeps Tab in the chat on a phone`, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openSite(page, `<aiconnect-chat variant="${form}" credit></aiconnect-chat>`);
    await page.locator(button).click();
    await expect(page.locator(layer)).toHaveAttribute('aria-modal', 'true');
    await expectFocusKept(page, layer);
  });

  test(`${form}: on a computer, Tab goes on to the page beside the chat`, async ({ page }) => {
    await page.setViewportSize(COMPUTER);
    await openSite(page, `<aiconnect-chat variant="${form}"></aiconnect-chat>`);
    await page.locator(button).click();
    await expect(page.locator(layer)).toBeVisible();
    await expect(page.locator(layer)).not.toHaveAttribute('aria-modal');
    const after = page.getByRole('button', { name: 'After' });
    await expect(async () => {
      await page.keyboard.press('Tab');
      await expect(after).toBeFocused({ timeout: 50 });
    }).toPass();
  });

  test(`${form}: a window narrowed around the open chat moves the focus from the page into it`, async ({ page }) => {
    await page.setViewportSize(COMPUTER);
    await openSite(page, `<aiconnect-chat variant="${form}"></aiconnect-chat>`);
    await page.locator(button).click();
    await page.getByRole('button', { name: 'Before' }).focus();
    await page.setViewportSize(PHONE);
    await expect(page.locator(layer)).toHaveAttribute('aria-modal', 'true');
    await expect.poll(() => holdsFocus(page, layer)).toBe(true);
    await page.setViewportSize(COMPUTER);
    await expect(page.locator(layer)).not.toHaveAttribute('aria-modal');
  });
}

for (const { form, viewport } of [
  { form: 'panel', viewport: PHONE }, { form: 'popup', viewport: PHONE }, { form: 'page', viewport: COMPUTER },
]) {
  test(`${form}: a chat open from the start over the whole screen takes the focus`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openSite(page, `<aiconnect-chat variant="${form}" open hide-launcher></aiconnect-chat>`);
    await expect.poll(() => holdsFocus(page, `.aic-${form}`)).toBe(true);
    await expectFocusKept(page, `.aic-${form}`);
  });
}

test('panel: one open from the start beside the page leaves the focus on the page', async ({ page }) => {
  await page.setViewportSize(COMPUTER);
  await openSite(page, '<aiconnect-chat variant="panel" open></aiconnect-chat>');
  await expect(page.locator('.aic-panel')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Before' })).toBeFocused();
});
