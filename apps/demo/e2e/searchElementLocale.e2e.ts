// A site can change the search element's language while a visitor is typing. The label and layout follow the
// element's locale, while the visitor's unsent question stays in the field.

import { expect, test } from '@playwright/test';
import { builtInModuleMessages } from '@tensorpass/aiconnect-react';

test('changing the search locale updates its label and direction without losing the draft', async ({ page }) => {
  await page.goto('/elements.html');
  const element = page.locator('aiconnect-search');
  const field = element.getByRole('searchbox');
  const bar = element.getByRole('search');
  const draft = 'Books about Cairo';
  await field.fill(draft);

  await element.evaluate((node) => node.setAttribute('locale', 'ar-EG'));
  await expect(field).toHaveAccessibleName(builtInModuleMessages.ar.searchLabel);
  await expect(bar).toHaveCSS('direction', 'rtl');
  await expect(field).toHaveValue(draft);

  await element.evaluate((node) => node.removeAttribute('locale'));
  await expect(field).toHaveAccessibleName(builtInModuleMessages.en.searchLabel);
  await expect(bar).toHaveCSS('direction', 'ltr');
  await expect(field).toHaveValue(draft);
});
