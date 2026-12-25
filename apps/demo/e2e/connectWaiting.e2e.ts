// The connect window while the wallet's own window waits for the visitor (#994). A click on the page behind the
// wallet's window hides it, and the window the site shows then says "Continue in AI Wallet" with nothing to press, so
// the visitor who lost the wallet's window had to close the connect window and start over. It carries the same
// connect button as before the first click, which asks the wallet again.

import { expect, test } from '@playwright/test';

interface SeenByTheWallet {
  connectCalls: number;
}

test('a visitor who lost the wallet window asks for it again from the connect window', async ({ page }) => {
  await page.addInitScript(() => {
    const seen = window as unknown as SeenByTheWallet;
    seen.connectCalls = 0;
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        // The wallet answers its status, then holds every connect until the visitor decides in its own window.
        request: (method: string) => {
          if (method === 'status') {
            return Promise.resolve({ connected: false });
          }
          seen.connectCalls += 1;
          return new Promise(() => undefined);
        },
        onLink: () => () => undefined,
      },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect your AI' }).click();
  const dialog = page.getByRole('dialog', { name: 'Connect your AI' });
  await dialog.getByRole('button', { name: 'Connect AI Wallet' }).click();
  await expect(dialog.getByText('Continue in AI Wallet')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Connect AI Wallet' })).toBeFocused();
  await expect.poll(() => page.evaluate(() => (window as unknown as SeenByTheWallet).connectCalls)).toBe(1);
  await dialog.getByRole('button', { name: 'Connect AI Wallet' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as SeenByTheWallet).connectCalls)).toBe(2);
  await expect(dialog.getByText('Continue in AI Wallet')).toBeVisible();
});
