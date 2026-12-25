// Dictated words join the text already in the question box or the search bar as the words of one dictation join
// each other: with nothing between them in Chinese, which is written without spaces between words, and with a space
// in English. So it goes when the visitor typed the start of a question and dictates the rest, and when they dictate
// a second time. The browser's speech recognition is played, on Chromium's fake microphone: each recognition that
// starts hears the next phrase.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  permissions: ['microphone'],
  locale: 'en-GB',
});

async function playRecognition(page: Page, phrases: string[]) {
  await page.addInitScript((heard) => {
    class PlayedRecognition {
      onresult: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        const transcript = heard.shift() ?? '';
        setTimeout(() => this.onresult?.({ results: { length: 1, 0: { isFinal: true, 0: { transcript } } } }));
      }
      stop() {
        setTimeout(() => this.onend?.());
      }
      abort() {
        setTimeout(() => this.onend?.());
      }
    }
    Object.assign(window, { SpeechRecognition: PlayedRecognition, webkitSpeechRecognition: PlayedRecognition });
  }, phrases);
}

const LANGUAGES = [
  { lang: 'zh', dictate: '语音输入', done: '完成', typed: '推荐一本', heard: '安静的书', joined: '推荐一本安静的书' },
  {
    lang: 'en', dictate: 'Dictate', done: 'Done', typed: 'Recommend a', heard: 'quiet book',
    joined: 'Recommend a quiet book',
  },
];

// Dictates the phrase the recognition hears, and presses Done once the bar shows it.
async function dictate(page: Page, labels: { dictate: string; done: string }, heard: string) {
  await page.getByRole('button', { name: labels.dictate }).click();
  await expect(page.locator('.aic-dictation-words')).toHaveText(heard);
  await page.getByRole('button', { name: labels.done }).click();
  await expect(page.getByRole('button', { name: labels.dictate })).toBeVisible();
}

const FIELDS: [string, string, (page: Page) => Locator][] = [
  ['question box', 'inline', (page) => page.locator('.aic-field-input')],
  ['search bar', 'search', (page) => page.locator('.aic-search-input')],
];

for (const { lang, typed, heard, joined, ...labels } of LANGUAGES) {
  for (const [name, module, field] of FIELDS) {
    test(`in ${lang}, words dictated after typed ones join them in the ${name}`, async ({ page }) => {
      await playRecognition(page, [heard]);
      await page.goto(`/?module=${module}&attachments&lang=${lang}`);
      await field(page).fill(typed);
      await dictate(page, labels, heard);
      await expect(field(page)).toHaveValue(joined);
    });
  }
}

test('in zh, a second dictation joins the first with nothing between', async ({ page }) => {
  const [zh] = LANGUAGES;
  await playRecognition(page, ['我想找一本书', '适合今晚读']);
  await page.goto('/?module=inline&attachments&lang=zh');
  await dictate(page, zh, '我想找一本书');
  await dictate(page, zh, '适合今晚读');
  await expect(page.locator('.aic-field-input')).toHaveValue('我想找一本书适合今晚读');
});
