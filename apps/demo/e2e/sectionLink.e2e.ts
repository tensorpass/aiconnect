// An answer's link to a section of the page, on a phone, where the module covers the screen (#2386). The tap
// closes the module and shows the section. A link the site handles itself, and a link on a wide screen, where the
// page beside the module stays in view, leave the module open.

import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const { userAgent, viewport, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];
const PHONE = { userAgent, viewport, deviceScaleFactor, isMobile, hasTouch };

// Opens a module of the demo on a page with a section far down it, and asks a question answered with a link there.
async function askForPrices(page: Page, module: 'popup' | 'panel') {
  await page.addInitScript(() => {
    const content = 'See [our prices](#prices).';
    const request = async (method: string, _params: unknown, onEvent: (event: unknown) => void) => {
      if (method !== 'chat') {
        return { connected: true, providerName: 'Claude', model: 'm' };
      }
      onEvent({ kind: 'start', providerName: 'Claude', model: 'm' });
      onEvent({ kind: 'text', delta: content });
      return { message: { role: 'assistant', content }, finishReason: 'stop', model: 'm' };
    };
    Object.assign(window, {
      aiwallet: { isAIWallet: true, opensOnAccount: true, request, onLink: () => () => undefined },
    });
  });
  await page.goto(`/?module=${module}`);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend',
    '<div style="height:3000px"></div><h2 id="prices">Prices</h2><div style="height:3000px"></div>'));
  await page.locator('button[aria-expanded]').first().click();
  await page.locator('textarea').fill('What does it cost?');
  await page.locator('button.aic-send').click();
  return page.getByRole('link', { name: 'our prices' });
}

test.describe('on a phone', () => {
  test.use(PHONE);

  for (const module of ['popup', 'panel'] as const) {
    test(`a tap on a link to a section closes the ${module} and shows the section`, async ({ page }) => {
      const link = await askForPrices(page, module);
      await link.tap();
      await expect(link).toBeHidden();
      await expect(page).toHaveURL(/#prices$/);
      await expect(page.locator('#prices')).toBeInViewport();
    });
  }

  test('a link the site handles itself leaves the module open', async ({ page }) => {
    const link = await askForPrices(page, 'popup');
    await link.evaluate((anchor) => anchor.addEventListener('click', (event) => event.preventDefault()));
    await link.tap();
    await page.waitForTimeout(500);
    await expect(link).toBeVisible();
  });
});

test('on a wide screen the module stays open beside the section', async ({ page }) => {
  const link = await askForPrices(page, 'popup');
  await link.click();
  await expect(page.locator('#prices')).toBeInViewport();
  await expect(link).toBeVisible();
});
