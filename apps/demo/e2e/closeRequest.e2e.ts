// The browser's close request on a layer that covers the screen (closeRequest.ts). Back on an Android phone
// sends it to the CloseWatcher made last. Chromium on a computer sends one for Escape alone, so the tests
// play Back with requestClose() on the last watcher the page still holds. On a phone of 360 pixels, Back
// closes the panel, the popup and the full page mode, and the conversation stays for the next opening. With
// a question's image open in the lightbox, Back closes the lightbox and the next Back closes the module.
// Escape still closes one layer for one press, and the watcher receives no request for it, since the
// modules cancel the key they handle: in the lightbox it closes the lightbox alone, and in the dictation
// bar it cancels the dictation alone. On a screen 820 pixels wide the panel sits beside the page and holds
// no watcher, so Back stays the browser's. The dictation hears Chromium's fake microphone and a played
// speech recognition.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Chromium's fake microphone, granted to the page, for the dictation.
test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  permissions: ['microphone'],
});

const FORMS = [
  { form: 'panel', opener: '.aic-launcher', layer: '.aic-panel' },
  { form: 'popup', opener: '.aic-fab', layer: '.aic-popup' },
  { form: 'page', opener: '.aic-launcher', layer: '.aic-page' },
];

// A PNG of one pixel, for the question's image.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64',
);

interface Watcher extends EventTarget {
  requestClose(): void;
  destroy(): void;
}

// What the page keeps for the tests: the watchers it still holds, in the order it made them, and how many
// close requests they received.
interface WatchedWindow {
  CloseWatcher: new () => Watcher;
  heldWatchers: Watcher[];
  closeRequests: number;
}

// Wraps the browser's CloseWatcher before the page's code runs, so the tests reach the watchers the modules make.
async function recordWatchers(page: Page) {
  await page.addInitScript(() => {
    const watched = window as unknown as WatchedWindow;
    const held: Watcher[] = [];
    const drop = (watcher: Watcher) => {
      const index = held.indexOf(watcher);
      if (index !== -1) {
        held.splice(index, 1);
      }
    };
    watched.heldWatchers = held;
    watched.closeRequests = 0;
    watched.CloseWatcher = class extends watched.CloseWatcher {
      constructor() {
        super();
        held.push(this);
        this.addEventListener('close', () => {
          watched.closeRequests += 1;
          drop(this);
        });
      }

      destroy() {
        drop(this);
        super.destroy();
      }
    };
  });
}

function heldWatchers(page: Page) {
  return page.evaluate(() => (window as unknown as WatchedWindow).heldWatchers.length);
}

function closeRequests(page: Page) {
  return page.evaluate(() => (window as unknown as WatchedWindow).closeRequests);
}

// Back on an Android phone: the close request, sent to the watcher made last.
async function back(page: Page) {
  await page.evaluate(() => (window as unknown as WatchedWindow).heldWatchers.at(-1)?.requestClose());
}

// The browser's speech recognition, played: it hears "A calm book" and ends when asked.
async function playRecognition(page: Page) {
  await page.addInitScript(() => {
    class PlayedRecognition {
      onresult: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        const results = { length: 1, 0: { isFinal: true, 0: { transcript: 'A calm book' } } };
        setTimeout(() => this.onresult?.({ results }));
      }
      stop() {
        setTimeout(() => this.onend?.());
      }
      abort() {
        setTimeout(() => this.onend?.());
      }
    }
    Object.assign(window, { SpeechRecognition: PlayedRecognition, webkitSpeechRecognition: PlayedRecognition });
  });
}

// A panel that covers the phone's screen, with a question that carries an image and the image open.
async function openLightbox(page: Page) {
  await page.goto('/?module=panel&attachments');
  await page.locator('.aic-launcher').click();
  await page.locator('.aic-composer input[type="file"]').setInputFiles({
    name: 'cover.png', mimeType: 'image/png', buffer: PIXEL,
  });
  const field = page.locator('.aic-field-input');
  await field.fill('Which book has this cover?');
  await field.press('Enter');
  await page.getByRole('button', { name: 'Open the image: cover.png' }).click();
  await expect(page.locator('.aic-lightbox')).toBeVisible();
}

test.describe('on a phone of 360 pixels', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test.beforeEach(async ({ page }) => {
    await recordWatchers(page);
  });

  for (const { form, opener, layer } of FORMS) {
    test(`Back closes the ${form}, and the conversation stays`, async ({ page }) => {
      await page.goto(`/?module=${form}`);
      const module = page.locator(layer);
      await page.locator(opener).click();
      await page.locator('.aic-suggestion').first().click();
      await expect(page.locator('.aic-question')).toContainText('A calm book for tonight');

      await back(page);
      await expect(module).toBeHidden();
      expect(page.url()).toContain(`/?module=${form}`);
      expect(await heldWatchers(page)).toBe(0);

      await page.locator(opener).click();
      await expect(page.locator('.aic-question')).toContainText('A calm book for tonight');
      await back(page);
      await expect(module).toBeHidden();
    });
  }

  test('Back closes the lightbox, and the next Back closes the panel', async ({ page }) => {
    await openLightbox(page);
    await back(page);
    await expect(page.locator('.aic-lightbox')).toHaveCount(0);
    await expect(page.locator('.aic-panel')).toBeVisible();

    await back(page);
    await expect(page.locator('.aic-panel')).toBeHidden();
  });

  test('Escape closes the lightbox alone, then the panel, and sends the watchers no request', async ({ page }) => {
    await openLightbox(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('.aic-lightbox')).toHaveCount(0);
    await expect(page.locator('.aic-panel')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('.aic-panel')).toBeHidden();
    expect(await closeRequests(page)).toBe(0);
    expect(await heldWatchers(page)).toBe(0);
  });

  test('Escape in the dictation bar cancels the dictation and leaves the panel open', async ({ page }) => {
    await playRecognition(page);
    await page.goto('/?module=panel&attachments');
    await page.locator('.aic-launcher').click();
    await page.getByRole('button', { name: 'Dictate' }).click();
    await expect(page.locator('.aic-dictation-words')).toHaveText('A calm book');

    await page.getByRole('button', { name: 'Cancel', exact: true }).press('Escape');
    await expect(page.locator('.aic-dictation')).toHaveCount(0);
    await expect(page.locator('.aic-panel')).toBeVisible();
    expect(await closeRequests(page)).toBe(0);
  });
});

test('on a screen 820 pixels wide, the panel beside the page holds no watcher', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 600 });
  await recordWatchers(page);
  await page.goto('/?module=panel');
  await page.locator('.aic-launcher').click();
  await expect(page.locator('.aic-panel')).toBeVisible();
  expect(await heldWatchers(page)).toBe(0);
});
