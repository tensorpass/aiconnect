// The Web Components and their loader on a page whose Content Security Policy leaves 'unsafe-inline' out of
// style-src, as many shops and company sites send it: the modules, the loader's button and the --aic-* tokens keep
// their styles with no violation, a site's own token set on :root still wins over the default, and the dark theme
// still applies. A <style> element a script adds is an inline style the browser blocks under such a policy, and
// the chat then drew with no styles at all: its floating button sat in the page's flow and its marks filled the
// page's width.

import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const require = createRequire(import.meta.url);

// A strict policy: nothing inline, with the data: images of the providers' marks the connect window shows.
const POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
].join('; ');

const SITE_ACCENT = 'rgb(1, 2, 3)';
const SYSTEM = 'You help customers of this shop.';

interface Shop {
  script: 'elements' | 'loader';
  theme?: 'dark';
  siteAccent?: boolean;
}

function shopPage({ script, theme, siteAccent }: Shop): string {
  const head = script === 'loader'
    ? '<script src="/csp/aiconnect-loader.js" defer></script>'
    : '<script src="/aiconnect-elements.js" defer></script>';
  const elementsSrc = script === 'loader' ? ' data-elements-src="/aiconnect-elements.js"' : '';
  return `<!doctype html>
<html lang="en"${theme ? ` data-aic-theme="${theme}"` : ''}>
<head><meta charset="utf-8"><title>Shop</title>${head}
${siteAccent ? '<link rel="stylesheet" href="/csp/site.css">' : ''}</head>
<body>
<h1>Shop</h1>
${script === 'elements' ? `<aiconnect-chat variant="inline" system="${SYSTEM}"></aiconnect-chat>` : ''}
<aiconnect-chat variant="popup" system="${SYSTEM}"${elementsSrc}></aiconnect-chat>
</body>
</html>`;
}

// Serves the shop under the policy on the demo's origin, with the loader from its build and the site's stylesheet.
async function openShop(page: Page, shop: Shop): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { violations: seen });
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  await page.route('/csp/shop.html', (route) => route.fulfill({
    headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': POLICY },
    body: shopPage(shop),
  }));
  await page.route('/csp/aiconnect-loader.js', async (route) => route.fulfill({
    headers: { 'content-type': 'text/javascript; charset=utf-8' },
    body: await readFile(require.resolve('@tensorpass/aiconnect-elements/aiconnect-loader.js')),
  }));
  await page.route('/csp/site.css', (route) => route.fulfill({
    headers: { 'content-type': 'text/css; charset=utf-8' },
    body: `:root { --aic-accent: ${SITE_ACCENT}; }`,
  }));
  await page.goto('/csp/shop.html');
  return () => page.evaluate(() => (window as unknown as { violations: string[] }).violations);
}

const tokenOf = (button: Locator, name: string) => button.evaluate(
  (element, token) => getComputedStyle(element).getPropertyValue(token).trim(),
  name,
);

for (const script of ['elements', 'loader'] as const) {
  test(`the ${script} script keeps its styles under a style-src without 'unsafe-inline'`, async ({ page }) => {
    const violations = await openShop(page, { script });
    const button = page.locator('.aic-fab');
    await expect(button).toBeVisible();
    await expect(button).toHaveCSS('position', 'fixed');
    expect(await tokenOf(button, '--aic-accent')).toBe('#0b0d12');
    if (script === 'elements') {
      await expect(page.getByRole('textbox', { name: 'Ask a question' })).toBeVisible();
    } else {
      // Pointing at the loader's button loads the Web Components script, a bundle of its own, which keeps the
      // tokens the loader gave the page.
      await button.hover();
      await page.waitForFunction(() => customElements.get('aiconnect-chat'));
      await expect(page.locator('aiconnect-chat .aic-fab')).toHaveCSS('position', 'fixed');
      expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(1);
    }
    expect(await violations()).toEqual([]);
  });

  test(`under the ${script} script a site's own token on :root wins over the default`, async ({ page }) => {
    const violations = await openShop(page, { script, siteAccent: true });
    const button = page.locator('.aic-fab');
    await expect(button).toHaveCSS('position', 'fixed');
    expect(await tokenOf(button, '--aic-accent')).toBe(SITE_ACCENT);
    expect(await violations()).toEqual([]);
  });

  test(`under the ${script} script the page's dark theme still applies`, async ({ page }) => {
    const violations = await openShop(page, { script, theme: 'dark' });
    const button = page.locator('.aic-fab');
    await expect(button).toHaveCSS('position', 'fixed');
    expect(await tokenOf(button, '--aic-accent')).toBe('#f3f4f6');
    expect(await violations()).toEqual([]);
  });
}
