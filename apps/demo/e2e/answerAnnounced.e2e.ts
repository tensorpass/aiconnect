// An answer that streams reaches a screen reader once, as it ends: its words enter a live region that is not busy,
// which then empties, and an answer the visitor stopped is not said. The gateway is played, and the answer comes word
// by word, since `route.fulfill` would give it whole. That whole answer, which ends in the event of its last words, has
// its own cases: the busy region must not say it too as it stops being busy. The summary of the steps and the cards,
// drawn once an answer ends, reach the screen reader too.

import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';
import type { PlayedPlan } from './playedGateway.ts';

const OPENERS: Record<string, string | null> = {
  inline: null, panel: '.aic-launcher', popup: '.aic-fab', page: '.aic-launcher', search: null,
};

async function streamAnswers(page: Page) {
  await page.addInitScript(() => {
    const send = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const address = input instanceof Request ? input.url : String(input);
      if (!address.includes('/v1/chat/completions')) {
        return send(input, init);
      }
      const event = (delta: unknown, reason: string | null) => new TextEncoder().encode(
        `data: ${JSON.stringify({ choices: [{ delta, finish_reason: reason }] })}\n\n`);
      const body = new ReadableStream({
        async start(stream) {
          for (const content of ['Try ', 'Piranesi, ', 'a ', 'quiet ', 'mystery.']) {
            stream.enqueue(event({ content }, null));
            await new Promise((resolve) => setTimeout(resolve, 200));
          }
          stream.enqueue(event({}, 'stop'));
          stream.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
          stream.close();
        },
      });
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
    };
  });
}

const SAID = 'Try Piranesi, a quiet mystery.';
const field = (page: Page) => page.locator('.aic-composer textarea, .aic-search-input').first();
const said = (page: Page) => page.evaluate(() => (globalThis as { said?: string[] }).said?.join(' ') ?? '');

interface Played {
  whole?: boolean;
  script?: PlayedPlan['script'];
}

// The model searches the catalog twice, then names Piranesi, which the demo draws as a card once the answer ends.
const SEARCH = { name: 'search_books', arguments: { mood: 'calm' } };
const twoSearches: PlayedPlan['script'] = (request) => (request.messages.at(-1)?.role === 'tool'
  ? 'Try Piranesi.' : { calls: [{ id: 's1', ...SEARCH }, { id: 's2', ...SEARCH }] });

// Opens a module, then keeps what live regions gain while they are not busy, which is what a screen reader says. A
// whole answer, or one a script plays, comes in one event.
async function openModule(page: Page, context: BrowserContext, module: string, played: Played = {}) {
  await playGateway(context, { active: true, answer: SAID, script: played.script });
  await signedIn(page);
  if (!played.whole && !played.script) {
    await streamAnswers(page);
  }
  await page.goto(`/?module=${module}&siteKey=${SITE_KEY}`);
  const opener = OPENERS[module];
  if (opener) {
    await page.locator(opener).click();
  }
  await expect(field(page)).toBeVisible();
  await page.evaluate(() => {
    const gained: string[] = [];
    (globalThis as { said?: string[] }).said = gained;
    new MutationObserver((changes) => changes.forEach(({ target, addedNodes }) => {
      const element = target instanceof Element ? target : target.parentElement;
      const live = element?.closest('[aria-live], [role="log"], [role="status"], [role="alert"]');
      if (live && !element?.closest('[aria-busy="true"]')) {
        gained.push(target.nodeType === Node.TEXT_NODE ? target.textContent ?? ''
          : [...addedNodes].map((node) => node.textContent).join(' '));
      }
    })).observe(document.body, { childList: true, characterData: true, subtree: true });
  });
}

for (const module of Object.keys(OPENERS)) {
  test(`${module}: a streamed answer is said once, outside the busy region`, async ({ page, context }) => {
    await openModule(page, context, module);
    await field(page).fill('A calm book');
    await page.keyboard.press('Enter');
    await expect(page.locator('.aic-answer')).toHaveText(SAID);
    await expect.poll(() => said(page)).toContain(SAID);
    await expect(page.getByText(SAID)).toHaveCount(1);
    expect((await said(page)).split(SAID)).toHaveLength(2);
  });
}

for (const module of Object.keys(OPENERS)) {
  test(`${module}: an answer that ends with its last words is said once`, async ({ page, context }) => {
    await openModule(page, context, module, { whole: true });
    await field(page).fill('A calm book');
    await page.keyboard.press('Enter');
    await expect.poll(() => said(page)).toContain(SAID);
    await expect(page.locator('.aic-log, .aic-search-result')).toHaveAttribute('aria-busy', 'false');
    await expect(page.getByText(SAID)).toHaveCount(1);
    expect((await said(page)).split(SAID)).toHaveLength(2);
  });
}

// The log stays busy a moment after an answer it announces, and the summary of the steps and the cards wait for it,
// so they are said after the answer, as they were before the hold.
for (const module of ['inline', 'search']) {
  test(`${module}: the steps and the card of an answer are said once it ends`, async ({ page, context }) => {
    await openModule(page, context, module, { script: twoSearches });
    await field(page).fill('A calm book');
    await page.keyboard.press('Enter');
    await expect(page.locator('.book-results')).toBeVisible();
    await expect.poll(() => said(page)).toContain('2 steps done');
    await expect.poll(() => said(page)).toContain('Susanna Clarke');
    expect((await said(page)).split('Try Piranesi.')).toHaveLength(2);
  });
}

test('an answer the visitor stopped is not said', async ({ page, context }) => {
  await openModule(page, context, 'inline');
  await field(page).fill('A calm book');
  await page.keyboard.press('Enter');
  await expect(page.locator('.aic-answer')).toContainText('Try');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.aic-stopped')).toBeVisible();
  await expect(page.getByRole('log')).toHaveAttribute('aria-busy', 'false');
  await page.waitForTimeout(300);
  expect(await said(page)).not.toContain('Try');
});
