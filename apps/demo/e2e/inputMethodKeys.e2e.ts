// The Enter and the Escape an input method takes, as Safari sends them: the composition of a Japanese or
// Chinese word has already ended, so the keydown reads isComposing false and only its key code 229 names
// the input method (WebKit bug 165004). Chromium sends no such press from Playwright's keyboard, so the
// tests dispatch it through the DevTools protocol. The question stays in the box and the popup stays open,
// while a plain Enter and a plain Escape still act. On a phone, where the popup covers the screen and holds
// a close watcher (closeRequest.ts), the input method's Escape leaves it open too. The search bar's Escape
// reads the same isImeKey, and has no test here: Chromium empties a search field on any Escape that no input
// method took, so a dispatched press cannot show what Safari does there.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

test.skip(({ browserName }) => browserName !== 'chromium', 'IME events use Chromium DevTools.');

const KEYS = {
  Enter: { code: 'Enter', windowsVirtualKeyCode: 13 },
  Escape: { code: 'Escape', windowsVirtualKeyCode: 27 },
};

// One keydown and its keyup on the focused element; an input method's press carries the key code 229.
async function press(page: Page, key: keyof typeof KEYS, byInputMethod: boolean) {
  const session = await page.context().newCDPSession(page);
  const { code, windowsVirtualKeyCode } = KEYS[key];
  const keyCode = byInputMethod ? 229 : windowsVirtualKeyCode;
  await session.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: keyCode });
  await session.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
  await session.detach();
}

async function openPopup(page: Page) {
  await page.goto('/?module=popup');
  await page.locator('.aic-fab').click();
  const field = page.getByRole('textbox', { name: 'Ask a question' });
  await expect(field).toBeFocused();
  return field;
}

test('the Enter that confirms a word sends nothing, and the next Enter sends the question', async ({ page }) => {
  const field = await openPopup(page);
  await field.fill('静かな本');
  await press(page, 'Enter', true);
  await expect(field).toHaveValue('静かな本');
  await expect(page.locator('.aic-question')).toHaveCount(0);

  await press(page, 'Enter', false);
  await expect(page.locator('.aic-question')).toContainText('静かな本');
});

test('the Escape that drops a word leaves the popup open, and the next Escape closes it', async ({ page }) => {
  const field = await openPopup(page);
  await field.fill('静かな');
  await press(page, 'Escape', true);
  await expect(page.locator('.aic-popup')).toBeVisible();
  await expect(field).toHaveValue('静かな');

  await press(page, 'Escape', false);
  await expect(page.locator('.aic-popup')).toBeHidden();
});

test.describe('on a phone of 360 pixels', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test('the Escape that drops a word leaves the popup that covers the screen open', async ({ page }) => {
    await page.goto('/?module=popup');
    await page.locator('.aic-fab').click();
    const field = page.getByRole('textbox', { name: 'Ask a question' });
    await field.fill('静かな');
    await press(page, 'Escape', true);
    await expect(page.locator('.aic-popup')).toBeVisible();
    await expect(field).toHaveValue('静かな');

    await press(page, 'Escape', false);
    await expect(page.locator('.aic-popup')).toBeHidden();
  });
});
