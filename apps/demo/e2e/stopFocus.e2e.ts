// A click on Send leaves the focus in the module's field, in the chat and in the search bar.
// Stop leaves once the answer ends, and the focus it held goes to the module's field instead of the page's body:
// when the visitor stops the answer from the keyboard, in the chat, the popup, the search bar and the Web
// Components' shadow root, and when the answer ends on its own while Stop held the focus. On an iPhone, a touch
// screen, the field stays unfocused, so the tap does not open the keyboard. The gateway of a signed in TensorPass
// account is played and holds each answer until the test lets it go.

import { devices, expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';

const IPHONE = devices['iPhone 15'];

// Asks from the keyboard, then tabs from the field to Stop.
async function askThenTabToStop(page: Page, field: Locator, question: string) {
  await field.fill(question);
  await field.press('Enter');
  const stop = page.getByRole('button', { name: 'Stop' });
  await expect(stop).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(stop).toBeFocused();
}

test('a click on Send leaves the focus in the question box and in the search bar', async ({ page, context }) => {
  await playGateway(context, { active: true });
  await signedIn(page);
  for (const [module, input] of [['inline', '.aic-field-input'], ['search', '.aic-search-input']]) {
    await page.goto(`/?module=${module}&siteKey=${SITE_KEY}`);
    await page.locator(input).fill('A calm book');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.locator('.aic-answer')).toHaveText('Try Piranesi.');
    await expect(page.locator(input)).toBeFocused();
  }
});

test('Stop from the keyboard hands the focus to the question box, in the chat and in the popup', async ({
  page, context,
}) => {
  await playGateway(context, { active: true, hold: true });
  await signedIn(page);
  await page.goto(`/?module=inline&siteKey=${SITE_KEY}`);
  const field = page.locator('.aic-field-input');
  await askThenTabToStop(page, field, 'A calm book');
  await page.keyboard.press('Enter');
  await expect(page.locator('.aic-turn').last()).toContainText('Answer stopped');
  await expect(field).toBeFocused();

  await page.goto(`/?module=popup&siteKey=${SITE_KEY}`);
  await page.locator('.aic-fab').click();
  const popupField = page.locator('.aic-popup .aic-field-input');
  await askThenTabToStop(page, popupField, 'A short book');
  await page.keyboard.press('Enter');
  await expect(popupField).toBeFocused();
});

test('Stop from the keyboard hands the focus to the search bar', async ({ page, context }) => {
  await playGateway(context, { active: true, hold: true });
  await signedIn(page);
  await page.goto(`/?module=search&siteKey=${SITE_KEY}`);
  const field = page.locator('.aic-search-input');
  await askThenTabToStop(page, field, 'A calm book');
  await page.keyboard.press('Enter');
  await expect(page.locator('.aic-search-result')).toContainText('Answer stopped');
  await expect(field).toBeFocused();
});

test('an answer that ends while Stop holds the focus hands it to the question box', async ({ page, context }) => {
  const gateway = await playGateway(context, { active: true, hold: true });
  await signedIn(page);
  await page.goto(`/?module=inline&siteKey=${SITE_KEY}`);
  const field = page.locator('.aic-field-input');
  await askThenTabToStop(page, field, 'A calm book');
  await gateway.release();
  await expect(page.locator('.aic-answer')).toHaveText('Try Piranesi.');
  await expect(field).toBeFocused();
});

test('Stop inside the shadow root of <aiconnect-chat> hands the focus to its question box', async ({
  page, context,
}) => {
  await playGateway(context, { active: true, hold: true });
  await signedIn(page);
  // The plain HTML page, given the site key on its script tag as a WordPress page would.
  await page.route('/elements.html', async (route) => {
    const page = await (await route.fetch()).text();
    const body = page.replace('<script src=', `<script data-site-key="${SITE_KEY}" src=`);
    await route.fulfill({ contentType: 'text/html', body });
  });
  await page.goto('/elements.html');
  const chat = page.locator('aiconnect-chat[variant="inline"]');
  const field = chat.locator('.aic-field-input');
  await field.fill('A calm book');
  await field.press('Enter');
  const stop = chat.getByRole('button', { name: 'Stop' });
  await stop.focus();
  await stop.press('Enter');
  await expect(chat.locator('.aic-turn').last()).toContainText('Answer stopped');
  await expect(field).toBeFocused();
});

test.describe('on an iPhone', () => {
  // Phones are emulated in Chromium, whatever browser the device list names.
  test.use({
    userAgent: IPHONE.userAgent, viewport: IPHONE.viewport, deviceScaleFactor: IPHONE.deviceScaleFactor,
    isMobile: IPHONE.isMobile, hasTouch: IPHONE.hasTouch,
  });

  test('a tap on Send or on Stop leaves the question box unfocused', async ({ page, context }) => {
    await playGateway(context, { active: true, hold: true });
    await signedIn(page);
    await page.goto(`/?module=inline&siteKey=${SITE_KEY}`);
    const field = page.locator('.aic-field-input');
    await field.fill('A calm book');
    await page.getByRole('button', { name: 'Send' }).tap();
    const stop = page.getByRole('button', { name: 'Stop' });
    await expect(stop).toBeVisible();
    await expect(field).not.toBeFocused();
    await stop.tap();
    await expect(page.locator('.aic-turn').last()).toContainText('Answer stopped');
    await expect(field).not.toBeFocused();
  });
});
