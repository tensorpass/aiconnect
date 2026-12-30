// The loader on a page whose chat comes, moves or leaves after the page has loaded (packages/elements/src/loader). An
// app in Vue, React or Svelte draws its chat itself, and Astro's router, Turbo and htmx put the next page in the place
// of this one without loading it. Each test changes a site's page the way such an app or router does. After each
// change the chat has one button, just before it and in the module's colours, and pressing that button opens the chat.

import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const LOADER = createRequire(import.meta.url).resolve('@tensorpass/aiconnect-elements/aiconnect-loader.js');
const CHAT = '<aiconnect-chat variant="panel" data-elements-src="/aiconnect-elements.js"></aiconnect-chat>';
const STAND_INS = 'span[data-variant]';

async function openPage(page: Page, content: string): Promise<void> {
  await page.route('/shop.html', (route) => route.fulfill({
    contentType: 'text/html', body: `<!doctype html><script src="/aiconnect-loader.js" defer></script><p>${content}`,
  }));
  await page.route('/aiconnect-loader.js', (route) => route.fulfill({ path: LOADER, contentType: 'text/javascript' }));
  await page.goto('/shop.html');
  await page.waitForLoadState('networkidle');
}

// Puts the next page in the place of this one, as a router does with the page it fetched.
function nextPage(content: string): void {
  const body = document.createElement('body');
  body.innerHTML = content;
  document.body.replaceWith(body);
}

const CHANGES: { name: string; first?: string; change(chat: string): void }[] = [
  {
    name: 'an app draws its chat after the page has loaded',
    first: 'The app draws here.',
    change: (chat) => {
      document.querySelector('p')!.innerHTML = chat;
    },
  },
  { name: 'a router brings the next page and its chat', change: nextPage },
  {
    // Astro's router replaces the head too, where the loader puts the design tokens.
    name: 'a router brings the next page and keeps the chat',
    change: () => {
      document.getElementById('aiconnect-tokens')!.remove();
      const body = document.createElement('body');
      body.append(document.querySelector('aiconnect-chat')!);
      document.body.replaceWith(body);
    },
  },
  {
    name: 'a router shows a page again from the copy it kept',
    change: () => document.body.replaceWith(document.body.cloneNode(true)),
  },
  {
    name: 'a router refreshes the page in place, without the button it does not know',
    change: () => document.querySelector('span[data-variant]')!.remove(),
  },
  {
    name: 'an app puts its next page just before the chat',
    change: () => document.querySelector('aiconnect-chat')!.before(document.createElement('main')),
  },
];

for (const { name, first = CHAT, change } of CHANGES) {
  test(`${name}: the chat has one button, which opens it`, async ({ page }) => {
    await openPage(page, first);
    for (let times = 0; times < 2; times += 1) {
      await page.evaluate(change, CHAT);
      await expect(page.locator(STAND_INS)).toHaveCount(1);
      const button = page.locator(`${STAND_INS}:has(+ aiconnect-chat) .aic-launcher`);
      await expect(button).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    }
    await page.locator('.aic-launcher').click();
    await expect(page.locator('aiconnect-chat .aic-panel')).toBeVisible();
    await expect(page.locator(STAND_INS)).toHaveCount(0);
  });
}

test('a chat an app takes away leaves no button behind', async ({ page }) => {
  await openPage(page, CHAT);
  await expect(page.locator(STAND_INS)).toHaveCount(1);
  await page.locator('aiconnect-chat').evaluate((chat) => chat.remove());
  await expect(page.locator(STAND_INS)).toHaveCount(0);
});

test('a loader in the body, which Turbo and htmx run again on each page, draws no second button', async ({ page }) => {
  await openPage(page, CHAT);
  await page.evaluate(nextPage, CHAT);
  await page.addScriptTag({ url: '/aiconnect-loader.js' });
  await expect(page.locator(STAND_INS)).toHaveCount(1);
});

test('a search bar on the next page loads the Web Components script as it nears the screen', async ({ page }) => {
  await openPage(page, CHAT);
  await page.evaluate(nextPage, '<aiconnect-search data-elements-src="/aiconnect-elements.js"></aiconnect-search>');
  await expect(page.locator('aiconnect-search').getByRole('searchbox')).toBeVisible();
});

test('a web sign in that returns to an app loads the Web Components script at once', async ({ page }) => {
  await openPage(page, 'The app draws here.');
  const asked = page.waitForRequest('/aiconnect-elements.js');
  await page.evaluate((chat) => {
    const signIn = { state: 'returned', expiresAt: Date.now() + 60_000 };
    localStorage.setItem('aiconnect:sign-in-window', JSON.stringify(signIn));
    history.replaceState(null, '', '?code=1&state=returned');
    document.querySelector('p')!.innerHTML = chat;
  }, CHAT);
  await asked;
});

test('the pages a visitor went through leave the memory', async ({ page }) => {
  await openPage(page, CHAT);
  const left = await page.evaluateHandle(() => new WeakRef(document.body));
  await page.evaluate(nextPage, CHAT);
  await expect(async () => {
    await page.requestGC();
    expect(await left.evaluate((body) => body.deref() === undefined)).toBe(true);
  }).toPass({ timeout: 10_000 });
});
