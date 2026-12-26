// A site that loads the small loader with a popup chat alone: a cold visit fetches no Web Components script, while
// an Android Use TensorPass hand over (both its home page landing and the starting page it returns to), an iPhone
// hand over to Safari with a draft in the fragment, and the next page of an open kept conversation each load the
// Web Components script at once.

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { handOverOf, PlayedTensorPassApp } from './playedTensorPassApp.ts';
import type { PlayedRequest } from './playedTensorPassApp.ts';

const require = createRequire(import.meta.url);
const LOADER_PATH = require.resolve('@tensorpass/aiconnect-elements/aiconnect-loader.js');
const ELEMENTS_PATH = require.resolve('@tensorpass/aiconnect-elements/aiconnect-elements.js');
// Keeps clear of 47760 and 47761, which androidLocalConnection.e2e.ts binds in parallel workers.
const APP_PORT = 47768;
const DRAFT = 'Cancel my last order';
const LINK = { connected: true, providerName: 'Claude', model: 'claude-sonnet-4-5' };
const IPHONE = devices['iPhone 15'];
const PIXEL = devices['Pixel 7'];

const popupHtml = `<!doctype html><meta charset="utf-8">`
  + `<meta name="viewport" content="width=device-width, initial-scale=1">`
  + `<script src="/aiconnect-loader.js" defer></script>`
  + `<aiconnect-chat variant="popup" system="Bookshop assistant" `
  + `data-elements-src="/aiconnect-elements.js"></aiconnect-chat>`;

interface LoaderSite {
  origin: string;
  loads: string[];
  close(): Promise<void>;
}

// A real loopback HTTP server rather than Playwright's route.fulfill, so Chromium keeps the page's loopback address
// space and lets Use TensorPass open its WebSocket to 127.0.0.1.
async function startLoaderSite(): Promise<LoaderSite> {
  const [loaderJs, elementsJs] = await Promise.all([readFile(LOADER_PATH), readFile(ELEMENTS_PATH)]);
  const loads: string[] = [];
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (path === '/aiconnect-loader.js') {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }).end(loaderJs);
    } else if (path === '/aiconnect-elements.js') {
      loads.push(path);
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }).end(elementsJs);
    } else {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(popupHtml);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://localhost:${port}`,
    loads,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function handOverAddress(page: Page, click: () => Promise<void>): Promise<string> {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Page.enable');
  const requested = new Promise<string>((resolve) => {
    devtools.on('Page.frameRequestedNavigation', ({ url }) => {
      if (url.startsWith('intent:')) {
        resolve(url);
      }
    });
  });
  await click();
  return requested;
}

async function* playApp(request: PlayedRequest): AsyncGenerator<object> {
  if (request.method !== 'chat') {
    yield { kind: 'result', result: LINK };
    return;
  }
  yield { kind: 'start', providerName: LINK.providerName, model: LINK.model };
  yield { kind: 'text', delta: 'Try Piranesi.' };
  yield {
    kind: 'result',
    result: { message: { role: 'assistant', content: 'Try Piranesi.' }, finishReason: 'stop', model: LINK.model },
  };
}

test.describe('Safari on an iPhone with the loader', () => {
  test.use({
    userAgent: IPHONE.userAgent, viewport: IPHONE.viewport, deviceScaleFactor: IPHONE.deviceScaleFactor,
    isMobile: IPHONE.isMobile, hasTouch: IPHONE.hasTouch,
  });

  test('a hand over fragment strips #aiconnect-draft= on load and holds the draft in the popup', async ({ page }) => {
    const site = await startLoaderSite();
    try {
      const shop = `${site.origin}/shop.html`;
      await page.goto(`${shop}#aiconnect-draft=${encodeURIComponent(DRAFT)}`);
      await expect(page).toHaveURL(shop);
      await expect(page.locator('span[data-variant]')).toHaveCount(0);
      await page.locator('aiconnect-chat .aic-fab').tap();
      await expect(page.locator('aiconnect-chat textarea[name=question]')).toHaveValue(DRAFT);
    } finally {
      await site.close();
    }
  });
});

test.describe('Chrome on Android with the loader', () => {
  test.use({
    userAgent: PIXEL.userAgent, viewport: PIXEL.viewport, deviceScaleFactor: PIXEL.deviceScaleFactor,
    isMobile: PIXEL.isMobile, hasTouch: PIXEL.hasTouch,
  });

  test('Use TensorPass lands on the home page, returns to the popup page and reconnects on reload', async ({
    page,
  }) => {
    const site = await startLoaderSite();
    const shop = `${site.origin}/shop.html`;
    await page.goto(shop);
    expect(site.loads).toHaveLength(0);
    await page.locator('span[data-variant=popup] .aic-fab').tap();
    const popup = page.locator('aiconnect-chat');
    await popup.locator('textarea[name=question]').fill(DRAFT);
    await popup.getByRole('button', { name: 'Send' }).tap();
    const intentUrl = await handOverAddress(page, () => popup.getByRole('button', { name: 'Use TensorPass' }).tap());
    const handOver = handOverOf(intentUrl);
    const app = new PlayedTensorPassApp(handOver, playApp, { protocol: 2 });
    await app.listen(APP_PORT);
    try {
      const landed = await page.context().newPage();
      await landed.goto(app.landing ?? '');
      await expect.poll(() => app.bindings.size).toBe(1);
      await expect(landed).toHaveURL(shop);
      await expect(landed.locator('span[data-variant]')).toHaveCount(0);
      await landed.locator('aiconnect-chat .aic-fab').tap();
      await expect(landed.locator('aiconnect-chat textarea[name=question]')).toHaveValue(DRAFT);
      app.endSocket();
      await landed.close();

      await page.reload();
      await expect(page.locator('span[data-variant]')).toHaveCount(0);
      await page.locator('aiconnect-chat .aic-fab').tap();
      await popup.getByRole('textbox', { name: 'Ask a question' }).fill('A book about the sea');
      await popup.getByRole('button', { name: 'Send' }).tap();
      await expect(popup.locator('.aic-answer')).toHaveText('Try Piranesi.');
    } finally {
      await Promise.all([app.close(), site.close()]);
    }
  });
});

test('a cold visit stays lazy, and an open popup reopens with its conversation on the next page', async ({ page }) => {
  const site = await startLoaderSite();
  try {
    await page.addInitScript(() => {
      Object.assign(window, {
        aiwallet: {
          isAIWallet: true,
          host: 'extension',
          onLink: () => () => undefined,
          request: async (method: string, _params: unknown, onEvent?: (event: unknown) => void) => {
            if (method === 'status' || method === 'connect') {
              return { connected: true, providerName: 'Claude', model: 'claude-test' };
            }
            onEvent?.({ kind: 'start', providerName: 'Claude', model: 'claude-test' });
            onEvent?.({ kind: 'text', delta: 'Read Piranesi.' });
            return { message: { role: 'assistant', content: 'Read Piranesi.' }, finishReason: 'stop', model: 'c' };
          },
        },
      });
    });
    await page.goto(`${site.origin}/shop.html`);
    expect(site.loads).toHaveLength(0);
    await page.locator('span[data-variant=popup] .aic-fab').click();
    const popup = page.locator('aiconnect-chat');
    await popup.getByRole('textbox', { name: 'Ask a question' }).fill('A calm book');
    await popup.getByRole('button', { name: 'Send' }).click();
    await expect(popup.locator('.aic-answer')).toHaveText('Read Piranesi.');

    await page.goto(`${site.origin}/next.html`);
    await expect(page.locator('aiconnect-chat')).toHaveAttribute('open', '');
    await expect(page.locator('aiconnect-chat .aic-question')).toHaveText([/A calm book$/]);
  } finally {
    await site.close();
  }
});
