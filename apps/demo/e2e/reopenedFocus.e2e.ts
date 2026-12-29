// A panel or popup the visitor left open opens again on the next page of a wide screen, and leaves the focus where
// the visitor has it (useOverlay.ts, #1605): the first Tab reaches the page's first link, and the site's search keeps
// what the visitor types there. Once the visitor goes into the chat, closing it gives the focus back as before: to the
// chat's button, or to the search for a chat without one. A chat that the loader draws and that opens again while the
// visitor is on its button takes the focus, so Enter does not close it. A site that keeps the chat closed as it opens
// again, then opens it from its own button, puts the focus in the question box. A reload stands for the next page,
// and a played wallet answers each question.

import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const LOADER = createRequire(import.meta.url).resolve('@tensorpass/aiconnect-elements/aiconnect-loader.js');

async function playWallet(page: Page) {
  await page.addInitScript(() => {
    const ANSWER = 'Try Piranesi.';
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: async (method: string, _params: unknown, onEvent?: (event: unknown) => void) => {
          if (method === 'status' || method === 'connect') {
            return { connected: true, providerName: 'Claude', model: 'claude-test' };
          }
          if (method !== 'chat') {
            return {};
          }
          onEvent?.({ kind: 'start', providerName: 'Claude', model: 'claude-test' });
          onEvent?.({ kind: 'text', delta: ANSWER });
          return { message: { role: 'assistant', content: ANSWER }, finishReason: 'stop', model: 'claude-test' };
        },
      },
    });
  });
}

// A site's page with a link, a search box and a panel of the Web Components, loaded by the script itself or by the
// loader. `head` goes before the chat, for a site's own script.
async function openSite(page: Page, { chat, loader = false, head = '' }: { chat: string; loader?: boolean;
  head?: string }) {
  await page.route('/site.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><script src="${loader ? '/aiconnect-loader.js' : '/aiconnect-elements.js'}" defer></script>
      ${head}<header><a href="#books">Books</a><input aria-label="Search the shop" autofocus></header>${chat}`,
  }));
  await page.route('/aiconnect-loader.js', (route) => route.fulfill({ path: LOADER, contentType: 'text/javascript' }));
  await page.goto('/site.html');
}

const PANEL = '<aiconnect-chat variant="panel" data-elements-src="/aiconnect-elements.js"></aiconnect-chat>';
const HIDDEN_LAUNCHER = '<aiconnect-chat variant="panel" hide-launcher></aiconnect-chat>';

const fieldOf = (scope: Page | Locator) => scope.getByRole('textbox', { name: 'Ask a question' });

// Asks one question in the open chat, which the next page takes back.
async function ask(page: Page) {
  await fieldOf(page).fill('A calm book');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.aic-answer')).toHaveText('Try Piranesi.');
}

// Asks one question in the open chat, then loads the page again with the chat left open.
async function askAndReload(page: Page) {
  await ask(page);
  await page.reload();
  await expect(page.locator('.aic-question')).toHaveText([/A calm book$/]);
}

for (const module of ['panel', 'popup']) {
  test(`the ${module} of the React package opens again on the next page and the first Tab reaches the page`, async ({
    page,
  }) => {
    await playWallet(page);
    await page.goto(`/?module=${module}`);
    await page.locator(module === 'panel' ? '.aic-launcher' : '.aic-fab').click();
    await askAndReload(page);
    await expect(page.locator(`.aic-${module}`)).toBeVisible();
    await expect(fieldOf(page)).not.toBeFocused();
    await page.keyboard.press('Tab');
    expect(await page.evaluate((layer) => document.activeElement?.closest(layer) === null, `.aic-${module}`))
      .toBe(true);
  });
}

test('a panel of the Web Components opens again with the focus in the site\'s search, and Tab goes on in the page',
  async ({ page }) => {
    await playWallet(page);
    await openSite(page, { chat: PANEL });
    await page.locator('aiconnect-chat .aic-launcher').click();
    await askAndReload(page);
    await expect(page.locator('aiconnect-chat .aic-panel')).toBeVisible();
    const search = page.getByRole('textbox', { name: 'Search the shop' });
    await expect(search).toBeFocused();
    await page.keyboard.type('winter tales');
    await expect(search).toHaveValue('winter tales');
    await expect(fieldOf(page)).toHaveValue('');
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('link', { name: 'Books' })).toBeFocused();
    // The site closes the chat while the visitor is on its link, which keeps the focus.
    await page.locator('aiconnect-chat').evaluate((chat: HTMLElement & { hide(): void }) => chat.hide());
    await expect(page.locator('aiconnect-chat .aic-panel')).toBeHidden();
    await expect(page.getByRole('link', { name: 'Books' })).toBeFocused();
  });

for (const close of ['Escape', 'its X']) {
  test(`once the visitor went into the chat that opened again, closing it with ${close} focuses its button`, async ({
    page,
  }) => {
    await playWallet(page);
    await openSite(page, { chat: PANEL });
    await page.locator('aiconnect-chat .aic-launcher').click();
    await askAndReload(page);
    await fieldOf(page).click();
    if (close === 'Escape') {
      await page.keyboard.press('Escape');
    } else {
      await page.locator('aiconnect-chat .aic-head').getByRole('button', { name: 'Close', exact: true }).click();
    }
    await expect(page.locator('aiconnect-chat .aic-panel')).toBeHidden();
    await expect(page.locator('aiconnect-chat .aic-launcher')).toBeFocused();
  });
}

// The chat is left open from its button, and the next page draws it without one.
test('a chat with no button that opens again gives the focus back to the site\'s search once closed', async ({
  page,
}) => {
  await playWallet(page);
  await openSite(page, { chat: PANEL });
  await page.locator('aiconnect-chat .aic-launcher').click();
  await ask(page);
  await page.unrouteAll();
  await openSite(page, { chat: HIDDEN_LAUNCHER });
  await expect(page.locator('aiconnect-chat .aic-panel')).toBeVisible();
  const search = page.getByRole('textbox', { name: 'Search the shop' });
  await expect(search).toBeFocused();
  await fieldOf(page).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('aiconnect-chat .aic-panel')).toBeHidden();
  await expect(search).toBeFocused();
});

test('the loader\'s chat that opens again with the visitor on its button takes the focus, and Enter leaves it open',
  async ({ page }) => {
    await playWallet(page);
    await openSite(page, { chat: PANEL, loader: true });
    // The stand-in opens the chat through its attribute, and the chat's own button opens it as the visitor's.
    await page.locator('.aic-launcher').first().click();
    await expect(page.locator('aiconnect-chat .aic-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('aiconnect-chat .aic-launcher').click();
    await ask(page);
    await page.reload();
    await page.getByRole('link', { name: 'Books' }).focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.locator('aiconnect-chat .aic-panel')).toBeVisible();
    await expect(fieldOf(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('aiconnect-chat .aic-panel')).toBeVisible();
    await expect(fieldOf(page)).toBeFocused();
  });

test('a site that keeps the chat closed as it opens again, then opens it from its own button, focuses the question box',
  async ({ page }) => {
    await playWallet(page);
    const refuse = `<script>
      window.reopened = false;
      document.addEventListener('aiconnect-toggle', (event) => {
        if (event.detail.restored) {
          window.reopened = true;
          event.target.hide();
        }
      });
    </script><button onclick="document.querySelector('aiconnect-chat').show()">Ask the shop</button>`;
    await openSite(page, { chat: PANEL });
    await page.locator('aiconnect-chat .aic-launcher').click();
    await ask(page);
    await page.unrouteAll();
    await openSite(page, { chat: PANEL, head: refuse });
    await page.waitForFunction(() => (window as { reopened?: boolean }).reopened);
    await expect(page.locator('aiconnect-chat .aic-panel')).toBeHidden();
    await page.getByRole('button', { name: 'Ask the shop' }).click();
    await expect(page.locator('aiconnect-chat .aic-panel')).toBeVisible();
    await expect(fieldOf(page)).toBeFocused();
  });
