// The bookshop reads a failed request through the Google Gen AI SDK, with the plan gateway played.

import { expect, test } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';

test('SDK mode shows the message inside a Google Gen AI error', async ({ context, page }) => {
  await playGateway(context, { active: false });
  await signedIn(page);
  await page.goto(`/?siteKey=${SITE_KEY}`);
  await page.getByRole('radio', { name: 'SDK mode' }).click();
  await page.getByRole('radio', { name: 'Google Gen AI' }).click();
  await page.getByPlaceholder('A calm book for tonight').fill('A calm book for tonight');
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(page.locator('.error')).toHaveText('TensorPass: This plan has no active subscription.');
});
