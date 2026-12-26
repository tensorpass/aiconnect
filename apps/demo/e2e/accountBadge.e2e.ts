// The account badge in a module's header (#1547): the model's tag gives way first, so the provider's name shows whole
// on a phone, beside the three buttons of a visitor who has a web account and AI Wallet.

import { expect, test } from '@playwright/test';

test('the provider name shows whole on a phone while the model tag gives way', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('aiconnect:web-account', JSON.stringify({ account: 'openrouter', key: 'sk-or-v1-played' }));
    const link = { connected: true, providerName: 'OpenRouter', model: 'anthropic/claude-sonnet-5-5' };
    const answer = { message: { role: 'assistant', content: 'Try Piranesi.' }, finishReason: 'stop' };
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: async (method: string) => (method === 'chat' ? answer : link),
      },
    });
  });
  await page.goto('/?module=panel');
  await page.locator('.aic-launcher').click();
  await page.getByRole('textbox', { name: 'Ask a question' }).fill('A calm book');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.aic-head').getByRole('button')).toHaveCount(3);

  for (const width of [320, 360, 390, 412]) {
    await page.setViewportSize({ width, height: 800 });
    const hidden = await page.locator('.aic-account-name').evaluate((name) => {
      const text = document.createRange();
      text.selectNodeContents(name);
      const end = Math.min(name.getBoundingClientRect().right, name.parentElement!.getBoundingClientRect().right);
      return text.getBoundingClientRect().right - end;
    });
    expect(hidden, `pixels of the name hidden at ${width}px`).toBeLessThan(0.01);
  }
});
