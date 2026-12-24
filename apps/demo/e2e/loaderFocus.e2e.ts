// The loader's stand-in for the button of a chat that opens over the page (packages/elements/src/loader/standIn.ts),
// reached from the keyboard. Tabbing to it loads the Web Components script. The chat's own button then takes its place
// and the focus it held, so Enter opens the chat. A visitor who tabbed on meanwhile keeps the focus where it went. The
// test serves a site's page with the loader on it, and holds the Web Components script back until it lets it go.

import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const LOADER = createRequire(import.meta.url).resolve('@tensorpass/aiconnect-elements/aiconnect-loader.js');

const OVERLAYS = [
  { variant: 'panel', button: '.aic-launcher', layer: '.aic-panel' },
  { variant: 'popup', button: '.aic-fab', layer: '.aic-popup' },
  { variant: 'page', button: '.aic-launcher', layer: '.aic-page' },
];

// Opens the page and tabs past its first button to the stand-in. The returned function lets the script go.
async function tabToStandIn(page: Page, { variant, button }: (typeof OVERLAYS)[number]): Promise<() => void> {
  let release = () => undefined as void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('/loader.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><script src="/aiconnect-loader.js" defer></script>
      <button>Before</button>
      <aiconnect-chat variant="${variant}" data-elements-src="/aiconnect-elements.js"></aiconnect-chat>
      <button>After</button>`,
  }));
  await page.route('/aiconnect-loader.js', (route) => route.fulfill({ path: LOADER, contentType: 'text/javascript' }));
  await page.route('/aiconnect-elements.js', async (route) => {
    await released;
    await route.continue();
  });
  await page.goto('/loader.html');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.locator(`span[data-variant] ${button}`)).toBeFocused();
  return release;
}

for (const overlay of OVERLAYS) {
  test(`${overlay.variant}: the chat's own button takes the focus of its stand-in, and Enter opens the chat`, async ({
    page,
  }) => {
    const release = await tabToStandIn(page, overlay);
    release();
    await expect(page.locator(`aiconnect-chat ${overlay.button}`)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator(`aiconnect-chat ${overlay.layer}`)).toBeVisible();
  });
}

test('a visitor who tabbed on while the script loaded keeps the focus there', async ({ page }) => {
  const release = await tabToStandIn(page, OVERLAYS[0]);
  await page.keyboard.press('Tab');
  const after = page.getByRole('button', { name: 'After' });
  await expect(after).toBeFocused();
  release();
  await expect(page.locator('span[data-variant]')).toHaveCount(0);
  await expect(after).toBeFocused();
});
