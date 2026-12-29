// The step shown while the wallet's own window waits for the visitor (#994), in the connect window and in a module's
// chat. A click on the page behind the wallet's window hides it, and the step the site shows then said "Continue in AI
// Wallet" with nothing to press. It carries a button that asks the wallet again for the AI the visitor picked.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

interface SeenByTheWallet {
  // The AI each connect asked for.
  askedFor: (string | undefined)[];
}

// A wallet in the page that answers its status, then holds every connect until the visitor decides in its own window.
async function walletThatWaits(page: Page) {
  await page.addInitScript(() => {
    const seen = window as unknown as SeenByTheWallet;
    seen.askedFor = [];
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        opensOnAccount: true,
        request: (method: string, params?: { provider?: string }) => {
          if (method === 'status') {
            return Promise.resolve({ connected: false });
          }
          seen.askedFor.push(params?.provider);
          return new Promise(() => undefined);
        },
        onLink: () => () => undefined,
      },
    });
  });
}

const askedFor = (page: Page) => () => page.evaluate(() => (window as unknown as SeenByTheWallet).askedFor);

test('a visitor who lost the wallet window asks for it again from the connect window', async ({ page }) => {
  await walletThatWaits(page);
  await page.goto('/');
  const open = page.getByRole('button', { name: 'Connect your AI' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Connect your AI' });
  await dialog.locator('.aic-choice[data-provider="claude"]').click();
  await expect(dialog.getByText('Continue in AI Wallet')).toBeVisible();
  await expect.poll(askedFor(page)).toEqual(['claude']);
  await dialog.getByRole('button', { name: 'Connect AI Wallet' }).click();
  await expect.poll(askedFor(page)).toEqual(['claude', 'claude']);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await open.click();
  await dialog.getByRole('button', { name: 'Connect AI Wallet' }).click();
  await expect.poll(askedFor(page)).toEqual(['claude', 'claude', 'claude']);
});

test('a visitor who lost the wallet window asks for it again from the chat', async ({ page }) => {
  await walletThatWaits(page);
  await page.goto('/?module=inline');
  await page.locator('.aic-choice[data-provider="claude"]').click();
  const step = page.locator('.aic-note');
  await expect(step.getByText('Continue in AI Wallet')).toBeVisible();
  await step.getByRole('button', { name: 'Connect AI Wallet' }).click();
  await expect.poll(askedFor(page)).toEqual(['claude', 'claude']);
});
