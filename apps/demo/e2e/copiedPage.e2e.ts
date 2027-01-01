// A site that swaps its pages without loading them, as Ruby on Rails does with Turbo. Turbo copies the page a visitor
// leaves with cloneNode() and shows the copy on Back. A copy made while the chat covered the page holds the page out of
// reach, as the chat had put it, and on main at e87f5953, 30 December 2026, it stayed so until a reload. The page comes
// back once the visitor closes the chat, or at once where the site closed the chat before the copy, as Turbo's handbook
// tells a site to do with its widgets. What the site itself had put out of reach stays so.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const PHONE = { width: 390, height: 844 };
const COMPUTER = { width: 1280, height: 800 };

const FORMS = [
  { form: 'panel', button: '.aic-launcher', viewport: PHONE },
  { form: 'popup', button: '.aic-fab', viewport: PHONE },
  { form: 'page', button: '.aic-launcher', viewport: COMPUTER },
];

async function openShop(page: Page, form: string) {
  await page.route('/shop.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">'
      + `<main><button>Add to basket</button></main><aiconnect-chat variant="${form}"></aiconnect-chat>`
      + '<button inert>Sold out</button><script src="/aiconnect-elements.js"></script>',
  }));
  await page.goto('/shop.html');
}

// The visitor goes to the next page and comes back to a copy of this one, made while the chat covers it.
async function leaveAndComeBack(page: Page, siteClosesChat: boolean) {
  await page.evaluate((closes) => {
    if (closes) {
      document.querySelector('aiconnect-chat')?.removeAttribute('open');
    }
    const copy = document.body.cloneNode(true);
    const next = document.createElement('body');
    next.innerHTML = '<h1>Returns</h1>';
    next.addEventListener('back', () => next.replaceWith(copy));
    document.body.replaceWith(next);
  }, siteClosesChat);
  await expect(page.getByRole('heading', { name: 'Returns' })).toBeVisible();
  await page.locator('body').dispatchEvent('back');
}

for (const { form, button, viewport } of FORMS) {
  for (const siteClosesChat of [false, true]) {
    const chat = siteClosesChat ? 'the site closed before the copy' : 'left open';

    test(`${form}: Back to a copied page gives the page back, with the chat ${chat}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await openShop(page, form);
      await page.locator(button).click();
      await expect(page.locator('main')).toHaveAttribute('inert');

      await leaveAndComeBack(page, siteClosesChat);
      if (!siteClosesChat) {
        await expect(page.locator(`.aic-${form}`)).toBeVisible();
        await page.keyboard.press('Escape');
      }
      await expect(page.locator(`.aic-${form}`)).toBeHidden();
      // Playwright's click() refuses an element under an `inert` one, which the browser gives no click.
      await page.getByRole('button', { name: 'Add to basket' }).click({ timeout: 3000 });
      await expect(page.getByText('Sold out')).toHaveAttribute('inert');
    });
  }
}
