// Logs the site's administrator in on WordPress's own page. WordPress focuses and selects the username field 200 ms
// after the load, which sends a password typed meanwhile into it, so the login waits for that focus before it types.

import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export async function logInAsAdmin(page: Page, site: string): Promise<void> {
  await page.goto(`${site}/wp-login.php`);
  const username = page.getByLabel('Username or Email Address');
  await expect(username).toBeFocused();
  await username.fill('admin');
  await page.getByLabel('Password', { exact: true }).fill(process.env.WP_ADMIN_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Log In' }).click();
  await page.waitForURL(/wp-admin/);
}
