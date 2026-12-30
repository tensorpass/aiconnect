// `open="false"` and `hide-launcher="false"` on `<aiconnect-chat>` read as no attribute, with the Web Components
// script and with the loader (packages/elements/src/booleanAttribute.ts), since React 18 and Vue 3 write a false
// boolean bound to an attribute of a custom element as the text `false`. The chat stays closed with its button, the
// button opens it, and closing it takes the attribute away.

import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const LOADER = createRequire(import.meta.url).resolve('@tensorpass/aiconnect-elements/aiconnect-loader.js');

const SCRIPTS = [
  { name: 'the Web Components script', src: '/aiconnect-elements.js', loader: false },
  { name: 'the loader', src: '/aiconnect-loader.js', loader: true },
];

async function openPage(page: Page, src: string, attribute: string): Promise<void> {
  await page.route('/flags.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><script src="${src}" defer></script>
      <aiconnect-chat variant="popup" ${attribute} data-elements-src="/aiconnect-elements.js"></aiconnect-chat>`,
  }));
  await page.route('/aiconnect-loader.js', (route) => route.fulfill({ path: LOADER, contentType: 'text/javascript' }));
  await page.goto('/flags.html');
  await page.waitForLoadState('networkidle');
}

// The button of the popup: the loader's stand-in before the element, or the element's own.
const buttonOf = (page: Page) => page.locator('.aic-fab').first();

for (const { name, src, loader } of SCRIPTS) {
  test(`with ${name}, open="false" leaves the chat closed, and its button opens it`, async ({ page }) => {
    await openPage(page, src, 'open="false"');
    const chat = page.locator('aiconnect-chat');
    await expect(buttonOf(page)).toBeVisible();
    await expect(chat.locator('.aic-popup')).toBeHidden();
    // The loader leaves the Web Components script for the visitor's first reach, as with no attribute.
    expect(await page.evaluate(() => customElements.get('aiconnect-chat') !== undefined)).toBe(!loader);
    await buttonOf(page).click();
    await expect(chat.locator('.aic-popup')).toBeVisible();
    await expect(chat).toHaveAttribute('open', '');
    await expect(chat).toHaveJSProperty('open', true);
    await page.keyboard.press('Escape');
    await expect(chat.locator('.aic-popup')).toBeHidden();
    await expect(chat).not.toHaveAttribute('open');
  });

  test(`with ${name}, hide-launcher="false" keeps the chat's button`, async ({ page }) => {
    await openPage(page, src, 'hide-launcher="false"');
    await expect(buttonOf(page)).toBeVisible();
    await buttonOf(page).click();
    await expect(page.locator('aiconnect-chat .aic-popup')).toBeVisible();
  });
}
