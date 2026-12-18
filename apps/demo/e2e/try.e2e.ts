// The local bookshop takes the same path with or without a signed-in account on the main demo.

import { expect, test } from '@playwright/test';

test('the bookshop offers a separate visit without an account', async ({ page }) => {
  await page.goto('/');
  const link = page.getByRole('link', { name: 'Try without an account' });
  await expect(link).toHaveAttribute('href', '/try.html');
  await link.click();
  await expect(page.getByRole('heading', { name: 'Books for every mood' })).toBeVisible();
});

test('a search and two order decisions stay on the page', async ({ page, baseURL }) => {
  const unexpected: string[] = [];
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL || url.pathname.startsWith('/api/')) {
      unexpected.push(url.href);
      return route.abort();
    }
    return route.continue();
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/try.html?siteKey=ignored');
  await button('A calm book for tonight').click();
  await expect(button('Order Piranesi')).toBeVisible();
  await page.getByText('search_books', { exact: true }).click();
  await expect(page.locator('pre').first()).toContainText('Susanna Clarke');
  await button('Order Piranesi').click();
  await expect(page.getByText('Susanna Clarke · 272 pages')).toBeVisible();
  await button('Decline').click();
  await expect(page.getByRole('status')).toContainText('No order');
  await button('Start over').click();
  await button('An adventure under 320 pages').click();
  await button('Order The Hobbit').click();
  await expect(page.getByText('J. R. R. Tolkien · 310 pages')).toBeVisible();
  await button('Approve').click();
  await expect(page.getByRole('status')).toContainText('Demo order #1');
  expect(unexpected).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('aiconnect:web-account'))).toBeNull();
});

test('a simulated outage can be retried and a stream can be stopped', async ({ page }) => {
  await page.goto('/try.html');
  await page.getByRole('button', { name: 'Simulate an error' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('status')).toContainText('Piranesi');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Order Piranesi' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Something funny and hopeful' }).click();
  await expect(page.getByRole('button', { name: 'Order Project Hail Mary' })).toBeVisible();
});

test('switching languages cancels a pending order and leaves the saved account alone', async ({ page }) => {
  const key = 'aiconnect:web-account';
  await page.addInitScript((name) => {
    localStorage.setItem(name, JSON.stringify({
      account: 'tensorpass', accessToken: 'unused', refreshToken: 'unused', expiresAt: 4_000_000_000_000,
    }));
  }, key);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/try.html');
  const account = await page.evaluate((name) => localStorage.getItem(name), key);
  await page.getByText('A calm book for tonight').click();
  await page.getByRole('button', { name: 'Order Piranesi' }).click();
  await expect(page.getByRole('button', { name: 'Approve' })).toBeVisible();
  for (const lang of ['ar', 'he', 'fr', 'zh', 'en']) {
    await page.getByRole('combobox').selectOption(lang);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.locator('html')).toHaveAttribute('dir', ['ar', 'he'].includes(lang) ? 'rtl' : 'ltr');
    await expect(page.getByRole('button')).toHaveCount(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
  expect(await page.evaluate((name) => localStorage.getItem(name), key)).toBe(account);
});
