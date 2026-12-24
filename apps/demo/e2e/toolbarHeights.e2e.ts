// The playground's bar lines its controls up: every choice of every control has the same height, whatever font
// its label falls back to. Hebrew and Arabic are drawn in Noto Sans Hebrew and Noto Sans Arabic, whose normal line
// height is taller than Reddit Sans's, and Chinese in the system's CJK font, so without a line height of its own the
// Language control stood taller than the others.

import { expect, test } from '@playwright/test';

const LANGUAGES = ['en', 'fr', 'he', 'ar', 'zh'];

for (const lang of LANGUAGES) {
  test(`every choice in the playground's bar has the same height in ${lang}`, async ({ page }) => {
    await page.goto(`/?module=popup&lang=${lang}`);
    const choices = page.locator('.playground-bar .segmented button');
    await expect(choices.first()).toBeVisible();
    // The fallback fonts load after the first paint, and they are what changes the height.
    await page.evaluate(() => document.fonts.ready);

    const heights = await choices.evaluateAll((buttons) =>
      buttons.map((button) => ({ label: button.textContent, height: button.getBoundingClientRect().height })));
    const first = heights[0]!.height;
    for (const { label, height } of heights) {
      expect(Math.abs(height - first), `height of ${label}`).toBeLessThanOrEqual(1);
    }
  });
}
