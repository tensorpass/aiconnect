// A link in an answer should keep the conversation in the tab. A jump within the page also has to uncover it
// on a phone, where the panel holds the page's scroll.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';

const SHOP = `/?module=panel&siteKey=${SITE_KEY}`;
const QUESTION = 'Where can I browse the books?';

async function ask(page: Page, href: string) {
  await playGateway(page.context(), { active: true, answer: `Browse [the shelf](${href}).` });
  await signedIn(page);
  await page.goto(SHOP);
  await page.locator('.aic-launcher').click();
  await page.getByRole('textbox', { name: 'Ask a question' }).fill(QUESTION);
  await page.keyboard.press('Enter');
  await page.getByRole('link', { name: 'the shelf' }).click();
}

test('a full link to another page of the site keeps the conversation in the tab', async ({ page, baseURL }) => {
  const next = `${baseURL}${SHOP}&shelf=all`;
  await ask(page, next);
  await expect(page).toHaveURL(next);
  await expect(page.locator('.aic-question').filter({ hasText: QUESTION })).toBeInViewport();
});

test('a link to a section of this page uncovers it on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ask(page, `${SHOP}#shelf-title`);
  await expect(page).toHaveURL(/#shelf-title$/);
  await expect(page.locator('.aic-panel')).toBeHidden();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await expect(page.locator('#shelf-title')).toBeInViewport();
  await page.locator('.aic-launcher').click();
  await expect(page.locator('.aic-question').filter({ hasText: QUESTION })).toBeInViewport();
});
