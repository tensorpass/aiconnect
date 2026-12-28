// The view a visitor picks their AI in. In a browser without AI Wallet, OpenRouter signs in on the page and ChatGPT
// opens the step that says what the extension is and how to add it, whose reload brings the waiting question back as a
// draft. With the wallet on the page, a row opens the wallet on the AI picked. The free answers' invitation and the
// site's cards come once the answer ended, and a used up credit shows without the red of a failure.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const step = (page: Page) => page.locator('.aic-get');
const row = (page: Page, id: string) => page.locator(`.aic-choice[data-provider="${id}"]`);

// A wallet in the page that this site has not connected yet. It keeps what the page asks it for.
async function walletNotConnected(page: Page, opensOnAccount = true) {
  await page.addInitScript((opens) => {
    const asked: unknown[] = [];
    Object.assign(window, {
      asked,
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        opensOnAccount: opens,
        onLink: () => () => undefined,
        request: async (method: string, params: unknown) => {
          asked.push([method, params]);
          return method === 'status' ? { connected: false } : new Promise(() => undefined);
        },
      },
    });
  }, opensOnAccount);
}

test('without the wallet, the AIs that need the extension say so, and the others sign in on the page', async ({
  page,
}) => {
  await page.goto('/?module=inline');
  await expect(page.locator('.aic-choice-name')).toHaveText([
    'Continue with ChatGPT', 'Continue with Claude', 'Continue with OpenRouter',
  ]);
  await expect(row(page, 'chatgpt').locator('.aic-choice-tag')).toHaveText('Extension');
  await expect(row(page, 'openrouter').locator('.aic-choice-tag')).toHaveCount(0);
  await page.getByRole('button', { name: 'More providers' }).click();
  await expect(row(page, 'gemini')).toBeVisible();
  await expect(row(page, 'mistral-key')).toBeVisible();
});

test('ChatGPT opens the step that explains the extension, and Back returns to its row', async ({ page }) => {
  await page.goto('/?module=inline');
  await row(page, 'chatgpt').click();
  const title = step(page).getByText('ChatGPT connects through AI Wallet');
  await expect(title).toBeFocused();
  await expect(step(page).getByRole('listitem')).toHaveText([
    'Add AI Wallet to your browser.', 'Open AI Wallet and sign in to ChatGPT.', 'Come back here and reload this page.',
  ]);
  const install = step(page).getByRole('link', { name: 'Add the extension to Chrome' });
  await expect(install).toHaveAttribute('target', '_blank');
  await expect(install).toHaveAttribute('href', /chromewebstore|tensorpass\.app\/wallet/);
  await step(page).getByRole('button', { name: 'Back' }).click();
  await expect(row(page, 'chatgpt')).toBeFocused();
});

test('the reload after the installation brings the waiting question back once', async ({ page }) => {
  await page.goto('/?module=inline');
  const field = page.getByRole('textbox', { name: 'Ask a question' });
  await field.fill('A calm book');
  await field.press('Enter');
  await row(page, 'claude').click();
  await step(page).getByRole('button', { name: 'I added it, reload this page' }).click();
  await expect(step(page)).toHaveCount(0);
  await expect(field).toHaveValue('A calm book');
  await page.reload();
  await expect(field).toHaveValue('');
});

test('with the wallet on the page, a row opens the wallet on the AI picked', async ({ page }) => {
  await walletNotConnected(page);
  await page.goto('/?module=inline');
  await expect(page.locator('.aic-choice-tag')).toHaveCount(0);
  await expect(page.locator('.aic-choice').first()).toContainText('Continue with AI Wallet');
  await row(page, 'claude').click();
  await expect(page.locator('.aic-note')).toBeVisible();
  const asked = await page.evaluate(() => (window as unknown as { asked: unknown[] }).asked);
  expect(asked.at(-1)).toEqual(['connect', { provider: 'claude' }]);
});

test('a wallet that does not open on an account shows its own row alone, and connects with none named', async ({
  page,
}) => {
  await walletNotConnected(page, false);
  await page.goto('/?module=inline');
  await expect(page.locator('.aic-choice')).toHaveText(['Continue with AI WalletThe accounts you added there']);
  await expect(page.getByRole('button', { name: 'More providers' })).toHaveCount(0);
  await page.locator('.aic-choice').click();
  await expect(page.locator('.aic-note')).toBeVisible();
  const asked = await page.evaluate(() => (window as unknown as { asked: unknown[] }).asked);
  expect(asked.at(-1)).toEqual(['connect', undefined]);
});

test('the connect window offers the same choices', async ({ page }) => {
  await walletNotConnected(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect your AI' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Connect your AI' });
  await dialog.getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { asked: unknown[] }).asked.at(-1)))
    .toEqual(['connect', { provider: 'chatgpt' }]);
});
