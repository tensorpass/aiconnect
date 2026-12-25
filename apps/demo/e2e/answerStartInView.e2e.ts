// A long answer in a live browser is read from its first line: while the turn fits in the log, the log follows the
// answer to its end, and once the answer grows past the log's height the log stops at the turn's start, so the
// question and the answer's opening lines stay in view (#1318). Scrolling to the end again follows the answer there.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

interface StreamWindow extends Window {
  __pushChunk?: (delta: string) => void;
  __finishStream?: () => void;
}

// A connected wallet whose chat answers with the chunks the test pushes.
async function stubWallet(page: Page) {
  await page.addInitScript(() => {
    const win = window as StreamWindow;
    const wallet = {
      isAIWallet: true,
      host: 'extension',
      onLink: () => () => undefined,
      request: async (method: string, _params: unknown, onEvent?: (event: unknown) => void) => {
        if (method === 'status') {
          return { connected: true, providerName: 'Test AI', model: 'test-model' };
        }
        if (method !== 'chat') {
          return {};
        }
        onEvent?.({ kind: 'start', providerName: 'Test AI', model: 'test-model' });
        let text = '';
        await new Promise<void>((resolve) => {
          win.__pushChunk = (delta: string) => {
            text += delta;
            onEvent?.({ kind: 'text', delta });
          };
          win.__finishStream = () => resolve();
        });
        return { text, model: 'test-model', toolCalls: [] };
      },
    };
    Object.assign(window, { aiwallet: wallet });
  });
}

// The log's scroll position, its end and the start of its last turn, in pixels from the top of its content.
async function logPlace(page: Page) {
  return page.locator('.aic-log').evaluate((log) => {
    const turns = log.querySelectorAll('.aic-turn');
    const last = turns[turns.length - 1];
    const turnStart = last.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop;
    return { top: log.scrollTop, end: log.scrollHeight - log.clientHeight, turnStart };
  });
}

const paragraph = (n: number) => `Paragraph ${n} of the answer, long enough to take a few lines. `.repeat(3);

test('a long answer stops at the start of its turn, and a short one is followed to its end', async ({ page }) => {
  await stubWallet(page);
  await page.goto('/?module=inline');
  await page.getByRole('textbox', { name: 'Ask a question' }).fill('Which book should I read next?');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.waitForFunction(() => typeof (window as StreamWindow).__pushChunk === 'function');

  // A first paragraph fits: the log follows it to its end.
  await page.evaluate((text) => (window as StreamWindow).__pushChunk?.(text), `${paragraph(1)}\n\n`);
  await expect(page.locator('.aic-log')).toContainText('Paragraph 1');
  let place = await logPlace(page);
  expect(place.top).toBeGreaterThanOrEqual(place.end - 1);

  // The answer grows past the log's height: the log shows the turn's start, and later lines move it no further.
  for (let n = 2; n <= 30; n += 1) {
    await page.evaluate((text) => (window as StreamWindow).__pushChunk?.(text), `${paragraph(n)}\n\n`);
  }
  await expect(page.locator('.aic-log')).toContainText('Paragraph 30');
  place = await logPlace(page);
  expect(place.end).toBeGreaterThan(place.turnStart);
  expect(Math.abs(place.top - place.turnStart)).toBeLessThanOrEqual(1);
  await expect(page.locator('.aic-turn').last().getByText('Which book should I read next?')).toBeInViewport();
  await page.evaluate(() => (window as StreamWindow).__finishStream?.());

  // Scrolled to the end by the visitor, the log stays at the end as the answer settles.
  await page.locator('.aic-log').evaluate((log) => {
    log.scrollTop = log.scrollHeight;
  });
  await page.waitForTimeout(100);
  place = await logPlace(page);
  expect(place.top).toBeGreaterThanOrEqual(place.end - 1);
});
