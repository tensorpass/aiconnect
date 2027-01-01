// The Web Components on a page that declares its language and gives the chat no locale: the loader's stand-in and the
// chat that takes its place both speak the page's language. A locale on the chat wins over the page.

import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';

const LOADER = createRequire(import.meta.url).resolve('@tensorpass/aiconnect-elements/aiconnect-loader.js');

const PAGES = [
  { html: 'lang="ar" dir="rtl"', chat: '', button: 'اسأل الذكاء الاصطناعي', dir: 'rtl' },
  { html: 'lang="fr-CA"', chat: '', button: 'Demandez à l\'IA', dir: 'ltr' },
  { html: 'lang="de"', chat: '', button: 'Ask AI', dir: 'ltr' },
  { html: 'lang="ar" dir="rtl"', chat: 'locale="en"', button: 'Ask AI', dir: 'ltr' },
];

for (const { html, chat, button, dir } of PAGES) {
  test(`<html ${html}> and <aiconnect-chat ${chat}>: the button reads "${button}"`, async ({ page }) => {
    await page.route('/language.html', (route) => route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html ${html}><script src="/aiconnect-loader.js" defer></script>
        <aiconnect-chat variant="panel" ${chat} data-elements-src="/aiconnect-elements.js"></aiconnect-chat></html>`,
    }));
    await page.route('/aiconnect-loader.js', (route) => route.fulfill({
      path: LOADER, contentType: 'text/javascript',
    }));
    await page.goto('/language.html');
    const standIn = page.locator('span[data-variant] .aic-launcher');
    await expect(standIn).toHaveText(button);
    await expect(standIn).toHaveCSS('direction', dir);
    await standIn.click();
    await expect(page.locator('aiconnect-chat .aic-panel')).toHaveCSS('direction', dir);
    await expect(page.locator('aiconnect-chat .aic-launcher')).toHaveText(button);
  });
}
