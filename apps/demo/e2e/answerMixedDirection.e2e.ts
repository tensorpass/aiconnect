// An Arabic or Hebrew answer whose sentences open with a Latin name, such as a book's title, reads right to left: the
// name stands at the right, where the sentence begins, in a heading, a paragraph and a list item alike, and the
// numbers of a list under such a heading keep to the right. The visitor's question that opens that way reads right to
// left too.
// Inline code in such an answer reads left to right, its `@`, `--` or dot at the end where it is written.

import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';

const ANSWERS = {
  ar: {
    answer: 'وجدت لك روايتين.\n\n## Piranesi هي الأنسب لك\n\nPiranesi رواية قصيرة.\n\n1. Gilead متوفرة أيضًا.',
  },
  he: {
    answer: 'מצאתי שני ספרים.\n\n## Piranesi הוא המתאים לך\n\nPiranesi הוא ספר קצר.\n\n1. Gilead זמין גם הוא.',
  },
};

// How far the first letter of the text stands from its last one: above 0 where the text begins at the right.
const beginsAtRight = (text: Locator) => text.evaluate((element) => {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const node = walker.nextNode()!;
  const at = (index: number) => {
    const range = document.createRange();
    range.setStart(node, index);
    range.setEnd(node, index + 1);
    return range.getBoundingClientRect().left;
  };
  return at(0) - at(node.textContent!.length - 1);
});

for (const [lang, { answer }] of Object.entries(ANSWERS)) {
  test(`${lang}: a sentence that opens with a Latin name begins at the right`, async ({ page, context }) => {
    await playGateway(context, { active: true, answer });
    await signedIn(page);
    await page.goto(`/?module=inline&lang=${lang}&siteKey=${SITE_KEY}`);
    await page.locator('.aic-field-input').fill('?');
    await page.keyboard.press('Enter');
    const shown = page.locator('.aic-answer');
    await expect(shown.locator('li')).toHaveCount(1);
    for (const text of await shown.locator('p, .aic-answer-heading, bdi').all()) {
      expect(await beginsAtRight(text), await text.textContent() ?? '').toBeGreaterThan(0);
    }
    await expect(shown.locator('ol')).toHaveCSS('direction', 'rtl');
  });
}

// The visitor's question that opens with a Latin name begins at the right, in the question box while it is typed,
// in its bubble once sent, and in the search bar, in an English module and in an Arabic one. Its words follow the
// hidden label a screen reader says first, so they are the last text of the bubble.
for (const lang of ['en', 'ar']) {
  test(`${lang}: an Arabic question that opens with a Latin name begins at the right`, async ({ page, context }) => {
    await playGateway(context, { active: true, answer: 'نعم.' });
    await signedIn(page);
    await page.goto(`/?module=inline&lang=${lang}&siteKey=${SITE_KEY}`);
    const field = page.locator('.aic-field-input');
    await field.fill('AI Wallet ما هو وكيف أثبته؟');
    await expect(field).toHaveAttribute('dir', 'rtl');
    await expect(field).toHaveCSS('direction', 'rtl');
    await page.keyboard.press('Enter');
    const question = page.locator('.aic-question');
    await expect(question).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('.aic-answer')).toHaveText('نعم.');
    await expect(question).toBeVisible();
    // The words are measured again until the bubble is laid out: an earlier reading found both letters at one place.
    await expect.poll(() => question.evaluate((element) => {
      const node = element.lastChild!;
      const at = (index: number) => {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        return range.getBoundingClientRect().left;
      };
      return at(0) - at(node.textContent!.length - 1);
    })).toBeGreaterThan(0);
  });

  test(`${lang}: the search bar lays out an Arabic query that opens with a Latin name right to left`, async ({
    page, context,
  }) => {
    await playGateway(context, { active: true, answer: 'نعم.' });
    await signedIn(page);
    await page.goto(`/?module=search&lang=${lang}&siteKey=${SITE_KEY}`);
    const field = page.locator('.aic-search-input');
    await field.fill('AI Wallet ما هو وكيف أثبته؟');
    await expect(field).toHaveAttribute('dir', 'rtl');
    await expect(field).toHaveCSS('direction', 'rtl');
    await page.keyboard.press('Enter');
    await expect(page.locator('.aic-answer')).toHaveText('نعم.');
    await expect(field).toHaveCSS('direction', 'rtl');
    // An English query in the same bar still reads left to right.
    await field.fill('What is SKU-12?');
    await expect(field).toHaveAttribute('dir', 'auto');
    await expect(field).toHaveCSS('direction', 'ltr');
  });
}

test('lines of one paragraph in two languages each begin at their own side', async ({ page, context }) => {
  await playGateway(context, { active: true, answer: 'Hello!\nمرحبا بك في المكتبة.' });
  await signedIn(page);
  await page.goto(`/?module=inline&lang=ar&siteKey=${SITE_KEY}`);
  await page.locator('.aic-field-input').fill('?');
  await page.keyboard.press('Enter');
  const shown = page.locator('.aic-answer p');
  await expect(shown).toContainText('المكتبة.');
  // The full stop ends the Arabic line at its left, and the exclamation mark the English one at its right.
  const [hello, arabic] = await shown.evaluate((element) => {
    const text = element.textContent!;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const lefts: number[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (let index = 0; index < node.textContent!.length; index += 1) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        lefts.push(range.getBoundingClientRect().left);
      }
    }
    const lineBreak = text.indexOf('\n');
    return [lefts[lineBreak - 1] - lefts[0], lefts[text.indexOf('.')] - lefts[lineBreak + 1]];
  });
  expect(hello).toBeGreaterThan(0);
  expect(arabic).toBeLessThan(0);
});

// The first character of each inline code stands at its left, as it is written.
test('ar: inline code keeps its @, its -- and its dot at the left', async ({ page, context }) => {
  const answer = 'حزمة npm هي `@tensorpass/aiconnect-elements`، ثبتها مع `--save-dev` واكتب المفتاح في `.env`.';
  await playGateway(context, { active: true, answer });
  await signedIn(page);
  await page.goto(`/?module=inline&lang=ar&siteKey=${SITE_KEY}`);
  await page.locator('.aic-field-input').fill('?');
  await page.keyboard.press('Enter');
  const code = page.locator('.aic-answer code');
  await expect(code).toHaveText(['@tensorpass/aiconnect-elements', '--save-dev', '.env']);
  for (const text of await code.all()) {
    expect(await beginsAtRight(text), await text.textContent() ?? '').toBeLessThan(0);
  }
});
