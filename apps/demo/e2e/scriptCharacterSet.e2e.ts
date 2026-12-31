// The built Web Components script and the built loader on a page that declares no character set, served by a host that
// names none for the script either. The browser then reads both as windows-1252, unless the script says it is UTF-8.

import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const SCRIPT = fileURLToPath(new URL('../../../packages/elements/dist/aiconnect-elements.js', import.meta.url));
const LOADER = fileURLToPath(new URL('../../../packages/elements/dist/aiconnect-loader.js', import.meta.url));
const PAGE = `<!doctype html>
<html lang="en">
  <body>
    <aiconnect-chat variant="inline" system="You recommend books."></aiconnect-chat>
    <script src="/built/aiconnect-elements.js"></script>
  </body>
</html>`;

test('the script draws its chat on a page that declares no character set', async ({ page }) => {
  await page.route('/no-character-set', (route) => route.fulfill({ contentType: 'text/html', body: PAGE }));
  await page.route('/built/aiconnect-elements.js', (route) => route.fulfill({
    path: SCRIPT, contentType: 'text/javascript',
  }));
  await page.goto('/no-character-set');
  expect(await page.evaluate(() => document.characterSet)).toBe('windows-1252');
  await expect(page.locator('aiconnect-chat').getByRole('textbox')).toBeVisible();
});

// The loader writes the words of its buttons as UTF-8, which only its byte order mark makes the browser read so here.
test('the loader writes its button\'s Hebrew words on a page that declares no character set', async ({ page }) => {
  await page.route('/no-character-set', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><html lang="he" dir="rtl"><body><aiconnect-chat variant="panel" locale="he"
      data-elements-src="/built/aiconnect-elements.js"></aiconnect-chat>
      <script src="/built/aiconnect-loader.js"></script></body></html>`,
  }));
  await page.route('/built/aiconnect-loader.js', (route) => route.fulfill({
    path: LOADER, contentType: 'text/javascript',
  }));
  await page.goto('/no-character-set');
  expect(await page.evaluate(() => document.characterSet)).toBe('windows-1252');
  await expect(page.locator('.aic-launcher')).toHaveText('שאלו את הבינה המלאכותית');
});
