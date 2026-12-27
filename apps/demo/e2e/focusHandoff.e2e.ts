// A control that leaves the page once used hands the focus it held to the module's field, as Stop does
// (stopFocus.e2e.ts): a suggested question, Try again after a failed answer, Try again after the plans failed to
// load, a file's Remove, and the dictation bar's Cancel and Done. Each is pressed from the keyboard. The gateway of
// a signed in TensorPass account is played; the dictation hears the browser's test microphone and a played speech
// recognition that writes "A calm book".

import { expect } from '@playwright/test';
import { test } from './microphoneTest.ts';
import type { Locator, Page } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';

// Moves the focus to the control and presses Enter on it, as a keyboard visitor does.
async function pressFromKeyboard(control: Locator) {
  await control.focus();
  await expect(control).toBeFocused();
  await control.press('Enter');
}

async function ask(page: Page, field: Locator, question: string) {
  await field.fill(question);
  await field.press('Enter');
  await expect(page.locator('.aic-question, .aic-search-result').first()).toBeVisible();
}

test('a suggested question hands the focus to the question box and to the search bar', async ({ page }) => {
  await page.goto('/?module=inline');
  await pressFromKeyboard(page.locator('.aic-suggestion').first());
  await expect(page.locator('.aic-question')).toContainText('A calm book for tonight');
  await expect(page.locator('.aic-field-input')).toBeFocused();

  await page.goto('/?module=search');
  await pressFromKeyboard(page.locator('.aic-suggestion').first());
  await expect(page.locator('.aic-search-result')).toBeVisible();
  await expect(page.locator('.aic-search-input')).toBeFocused();
});

test('Try again after a failed answer hands the focus to the question box and to the search bar', async ({
  page, context,
}) => {
  const plan = { active: true, chatFails: true };
  await playGateway(context, plan);
  await signedIn(page);
  for (const [module, field] of [['inline', '.aic-field-input'], ['search', '.aic-search-input']]) {
    plan.chatFails = true;
    await page.goto(`/?module=${module}&siteKey=${SITE_KEY}`);
    await ask(page, page.locator(field), 'A calm book');
    const retry = page.locator('.aic-error').getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible();
    plan.chatFails = false;
    await pressFromKeyboard(retry);
    await expect(page.locator('.aic-answer')).toHaveText('Try Piranesi.');
    await expect(page.locator(field)).toBeFocused();
  }
});

test('Try again after the plans failed to load hands the focus to the question box', async ({ page, context }) => {
  const plan = { active: false, plansFail: true };
  await playGateway(context, plan);
  await signedIn(page);
  await page.goto(`/?module=inline&siteKey=${SITE_KEY}`);
  await ask(page, page.locator('.aic-field-input'), 'A calm book');
  const retry = page.locator('.aic-plan-offer').getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  plan.plansFail = false;
  await pressFromKeyboard(retry);
  await expect(page.locator('.aic-plan-price')).toHaveCount(3);
  await expect(page.locator('.aic-field-input')).toBeFocused();
});

test('a file\'s Remove hands the focus to the question box', async ({ page, context }) => {
  await playGateway(context, { active: true });
  await signedIn(page);
  await page.goto(`/?module=inline&attachments&siteKey=${SITE_KEY}`);
  await page.locator('.aic-composer input[type="file"]').setInputFiles({
    name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Books I liked: Piranesi.'),
  });
  await pressFromKeyboard(page.getByRole('button', { name: 'Remove notes.txt' }));
  await expect(page.locator('.aic-chip')).toHaveCount(0);
  await expect(page.locator('.aic-field-input')).toBeFocused();
});

test.describe('dictation', () => {
  // The browser's speech recognition, played: it hears "A calm book" and ends when asked.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      class PlayedRecognition {
        lang = '';
        continuous = false;
        interimResults = false;
        onresult: ((event: unknown) => void) | null = null;
        onerror: ((event: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        start() {
          const results = { length: 1, 0: { isFinal: true, 0: { transcript: 'A calm book' } } };
          setTimeout(() => this.onresult?.({ results }));
        }
        stop() {
          // Keep transcription pending until the test has observed the disabled Done button.
          Object.assign(window, { finishTranscription: () => this.onend?.() });
        }
        abort() {
          setTimeout(() => this.onend?.());
        }
      }
      Object.assign(window, { SpeechRecognition: PlayedRecognition, webkitSpeechRecognition: PlayedRecognition });
    });
  });

  for (const [module, field] of [['inline', '.aic-field-input'], ['search', '.aic-search-input']]) {
    test(`${module}: Cancel and Done hand the focus to the field`, async ({ page, context }) => {
      await playGateway(context, { active: true });
      await signedIn(page);
      await page.goto(`/?module=${module}&attachments&siteKey=${SITE_KEY}`);
      const dictate = page.getByRole('button', { name: 'Dictate' });

      await dictate.click();
      await expect(page.locator('.aic-dictation-words')).toHaveText('A calm book');
      await pressFromKeyboard(page.getByRole('button', { name: 'Cancel', exact: true }));
      await expect(page.locator('.aic-dictation')).toHaveCount(0);
      await expect(page.locator(field)).toBeFocused();
      await expect(page.locator(field)).toHaveValue('');

      await dictate.click();
      await expect(page.locator('.aic-dictation-words')).toHaveText('A calm book');
      const done = page.getByRole('button', { name: 'Done' });
      await pressFromKeyboard(done);
      await expect(done).toBeDisabled();
      await expect(done).toBeFocused();
      await page.evaluate(() => (window as unknown as { finishTranscription: () => void }).finishTranscription());
      await expect(page.locator(field)).toHaveValue('A calm book');
      await expect(page.locator(field)).toBeFocused();
    });
  }
});
