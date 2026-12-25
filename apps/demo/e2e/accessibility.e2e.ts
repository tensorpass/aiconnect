// The five modules and the page of the Web Components, read by axe against the WCAG 2.2 AA rules it can check, in the
// light and the dark theme, in English and in Hebrew. Each module is read with answers on the page and with the
// invitation to sign in that follows the last free answer.

import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { asVisitorBrowser, playFreeAnswers, playGateway, signedIn, SITE_KEY } from './playedGateway.ts';

const THEMES = ['light', 'dark'];
const LANGUAGES = ['en', 'he'];
const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// The free answers the played gateway gives, each asked for in turn.
const FREE_ANSWERS = 3;

const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/143.0.0.0 Safari/537.36';

// Each chat module, with the button that opens it where it starts closed.
const CHATS = [
  { module: 'panel', opener: '.aic-launcher' },
  { module: 'popup', opener: '.aic-fab' },
  { module: 'page', opener: '.aic-launcher' },
  { module: 'inline', opener: null },
];

const LOOKS = THEMES.flatMap((theme) => LANGUAGES.map((lang) => ({ theme, lang })));

async function expectNoViolation(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze();
  expect(violations).toEqual([]);
}

test.describe('a visitor with the free answers', () => {
  test.use({ userAgent: CHROME });

  for (const { theme, lang } of LOOKS) {
    for (const { module, opener } of CHATS) {
      test(`the ${module} module, ${theme}, ${lang}`, async ({ page, context }) => {
        await playFreeAnswers(context, { left: FREE_ANSWERS });
        await asVisitorBrowser(page);
        await page.goto(`/?module=${module}&siteKey=${SITE_KEY}&theme=${theme}&lang=${lang}`);
        if (opener) {
          await page.locator(opener).click();
        }
        const chat = page.locator(`.aic-${module}`);
        // Axe would read the half drawn colours of a module that is still opening.
        await chat.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
        for (let asked = 1; asked <= FREE_ANSWERS; asked += 1) {
          await chat.getByRole('textbox').fill('A calm book');
          await chat.locator('button[type="submit"]').click();
          await expect(chat.locator('.aic-answer')).toHaveCount(asked);
          await expect(chat.locator('.aic-answer').last()).toContainText('Try Piranesi.');
        }
        await expect(chat.locator('.aic-invite')).toBeVisible();
        await expectNoViolation(page);
      });
    }

    test(`the search module, ${theme}, ${lang}`, async ({ page, context }) => {
      await playFreeAnswers(context, { left: FREE_ANSWERS });
      await asVisitorBrowser(page);
      await page.goto(`/?module=search&siteKey=${SITE_KEY}&theme=${theme}&lang=${lang}`);
      const field = page.locator('.aic-search-input');
      await field.fill('A calm book');
      await field.press('Enter');
      await expect(page.locator('.aic-search-result .aic-answer')).toContainText('Try Piranesi.');
      await expectNoViolation(page);
    });
  }
});

for (const { theme, lang } of LOOKS) {
  test(`the page of the Web Components, ${theme}, ${lang}`, async ({ page, context }) => {
    await playGateway(context, { active: true });

    await page.route('**/elements.html**', async (route) => {
      const html = await (await route.fetch()).text();
      const body = html.replace('<script src=', `<script data-site-key="${SITE_KEY}" src=`);
      await route.fulfill({ contentType: 'text/html', body });
    });

    // First, check the connection screen as a visitor.
    await page.goto(`/elements.html?theme=${theme}&lang=${lang}`);

    const chat = page.locator('aiconnect-chat[variant="inline"]');
    await expect(chat.locator('.aic-connect-card')).toBeVisible();
    await expectNoViolation(page);

    // Sign in, reload, and check an answered question.
    await signedIn(page);
    await page.reload();

    const field = chat.locator('.aic-field-input');
    await field.fill('A calm book');
    await field.press('Enter');

    await expect(chat.locator('.aic-answer')).toContainText('Try Piranesi.');
    await expectNoViolation(page);
  });
}
