// A visitor scrolls up in the conversation while the answer is still written, in the modules playground with the
// TensorPass gateway played. The page's own `fetch` streams the answer, a few words every 50 ms, since a route of
// Playwright answers in one piece. On main at e87f595 (0.1.30), 30 December 2026, each piece of the answer took a
// visitor who scrolled at 600 pixels a second or less back to its end.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';

// The pieces of the answer, 12 seconds of it, and the one a test waits for, once the answer is taller than its log.
const PIECES = 240;
const TALL = 'word 90 ';

// With `order`, the first answer comes in one piece and asks for an order, whose approval brings the answer above.
function streamAnswer({ pieces, order }: { pieces: number; order: boolean }) {
  const send = window.fetch;
  let orders = order;
  window.fetch = async (input, init) => {
    if (!String(input instanceof Request ? input.url : input).includes('/chat/completions')) {
      return send(input, init);
    }
    const body = new ReadableStream({ start(answer) {
      if (orders) {
        orders = false;
        const call = { name: 'place_order', arguments: '{"title":"Piranesi","copies":1}' };
        const delta = { content: 'A book. '.repeat(400), tool_calls: [{ index: 0, id: 'o1', function: call }] };
        const choices = [{ delta, finish_reason: 'tool_calls' }];
        answer.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices })}\n\n`));
        answer.close();
        return;
      }
      let count = 0;
      const timer = setInterval(() => {
        count += 1;
        const content = `word ${count} of a long answer${count % 6 ? ' ' : '.\n\n'}`;
        const choices = [count < pieces ? { delta: { content } } : { delta: {}, finish_reason: 'stop' }];
        answer.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices })}\n\n`));
        if (count === pieces) {
          clearInterval(timer);
          answer.close();
        }
      }, 50);
    } });
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
  };
}

// The pixels of the conversation under what the log shows.
const below = (log: Locator) => log.evaluate((box) => box.scrollHeight - box.scrollTop - box.clientHeight);
const top = (log: Locator) => log.evaluate((box) => box.scrollTop);

// Scrolls the log as a trackpad or a finger does, at `speed` pixels a second, up for a positive distance.
async function scroll(page: Page, log: Locator, distance: number, speed: number) {
  const box = (await log.boundingBox())!;
  const browser = await page.context().newCDPSession(page);
  await browser.send('Input.synthesizeScrollGesture', {
    x: box.x + box.width / 2, y: box.y + box.height / 2, yDistance: distance, speed, gestureSourceType: 'mouse',
  });
}

async function askQuestion(page: Page, order: boolean): Promise<Locator> {
  await playGateway(page.context(), { active: true });
  await signedIn(page);
  await page.addInitScript(streamAnswer, { pieces: PIECES, order });
  await page.goto(`/?module=inline&approval=ask&siteKey=${SITE_KEY}`);
  await page.getByRole('textbox', { name: 'Ask a question' }).fill('Tell me more');
  await page.keyboard.press('Enter');
  return page.locator('.aic-log');
}

// The log of a conversation whose answer is still written and is taller than the log.
async function longAnswer(page: Page): Promise<Locator> {
  const log = await askQuestion(page, false);
  await expect(page.locator('.aic-answer')).toContainText(TALL);
  return log;
}

// The log keeps the end of the answer in view while more of it comes.
async function expectFollows(page: Page, log: Locator) {
  const end = await top(log);
  await expect.poll(() => top(log)).toBeGreaterThan(end + 40);
  await expect.poll(() => below(log)).toBeLessThan(2);
  await expect(page.locator('.aic-stop')).toBeVisible();
}

// The log stays where the visitor left it while more of the answer comes, once the browser's smooth scroll ended.
async function expectLeftAlone(page: Page, log: Locator) {
  let left = -1;
  await expect.poll(async () => {
    const before = left;
    left = await top(log);
    return left === before;
  }).toBe(true);
  const under = await below(log);
  await expect.poll(() => below(log)).toBeGreaterThan(under + 40);
  expect(await top(log)).toBe(left);
  await expect(page.locator('.aic-stop')).toBeVisible();
}

test('a slow scroll up leaves the end of an answer that is still written, and a scroll down follows it again', async ({
  page,
}) => {
  const log = await longAnswer(page);
  await scroll(page, log, 120, 300);
  expect(await below(log)).toBeGreaterThan(100);
  await expectLeftAlone(page, log);

  await scroll(page, log, -2000, 4000);
  await expect.poll(() => below(log)).toBeLessThan(2);
  await expectFollows(page, log);
});

test('the up arrow key leaves the end of an answer that is still written', async ({ page }) => {
  const log = await longAnswer(page);
  await log.click();
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => below(log)).toBeGreaterThan(30);
  await expectLeftAlone(page, log);
});

test('a visitor who moved a little to read an approval card follows the answer once they approve', async ({ page }) => {
  const log = await askQuestion(page, true);
  const approve = page.getByRole('button', { name: 'Approve', exact: true });
  await expect(approve).toBeEnabled();
  await scroll(page, log, 30, 300);
  expect(await below(log)).toBeGreaterThan(20);
  await approve.click();
  await expectFollows(page, log);
});
