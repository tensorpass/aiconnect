// "Always approve in this chat" taken back, the gateway played: while the choice is remembered, a bar over the
// question box says such actions run without asking, an order runs with no card, and Ask me first makes the next
// order ask again with the conversation, its orders and their results kept. It counts for the answer that runs too.
// New chat takes the bar away with the conversation, and the bar reads in the chat's language.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';
import type { PlayedAnswer, PlayedRequest } from './playedGateway.ts';

const TITLES: Record<string, string> = { o1: 'Piranesi', o2: 'Gilead', o3: 'The Hobbit' };

// The played model orders the book of the id the visitor names, and says so once the order ran.
function playedShop() {
  const requests: PlayedRequest[] = [];
  const script = (request: PlayedRequest): PlayedAnswer => {
    requests.push(request);
    const last = request.messages.at(-1)!;
    const id = last.role === 'tool' ? last.tool_call_id! : String(last.content);
    return last.role === 'tool' ? `Done with ${id}.`
      : { calls: [{ id, name: 'place_order', arguments: { title: TITLES[id] } }] };
  };
  return { requests, script };
}

const card = (page: Page) => page.locator('.aic-approval[data-state="pending"]');
const clearButton = (page: Page) => page.getByRole('button', { name: 'Ask me first' });

async function order(page: Page, id: string) {
  await page.locator('.aic-field-input').fill(id);
  await page.keyboard.press('Enter');
}

async function rememberFirstOrder(page: Page, lang = 'en') {
  await signedIn(page);
  await page.goto(`/?module=inline&approval=ask&lang=${lang}&siteKey=${SITE_KEY}`);
  await order(page, 'o1');
  await expect(card(page)).toBeVisible();
  await expect(page.locator('.aic-remembered p')).toHaveCount(0);
  await card(page).getByRole('button').last().click();
  await expect(page.locator('.aic-answer').last()).toHaveText('Done with o1.');
}

test('Ask me first makes the next order ask again and keeps the conversation', async ({ page, context }) => {
  const shop = playedShop();
  await playGateway(context, { active: true, script: shop.script });
  await rememberFirstOrder(page);
  await expect(page.locator('.aic-remembered p')).toHaveText('Actions you always approve run without asking.');

  await order(page, 'o2');
  await expect(page.locator('.aic-answer').last()).toHaveText('Done with o2.');
  await expect(card(page)).toHaveCount(0);

  await clearButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(clearButton(page)).toHaveCount(0);
  await expect(page.locator('.aic-remembered[aria-live="polite"]')).toHaveText('Approvals cleared.');
  await expect(page.locator('.aic-field-input')).toBeFocused();
  await expect(page.locator('.aic-turn')).toHaveCount(2);

  await order(page, 'o3');
  await expect(card(page)).toContainText('The Hobbit');
  await expect(page.locator('.aic-remembered p')).toHaveCount(0);
  await card(page).getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.locator('.aic-answer').last()).toHaveText('Done with o3.');
  await expect(clearButton(page)).toHaveCount(0);
  const results = shop.requests.at(-1)!.messages.filter((message) => message.role === 'tool');
  expect(results.map((message) => message.tool_call_id)).toEqual(['o1', 'o2', 'o3']);
});

test('approvals cleared while an answer runs make its next order ask', async ({ page, context }) => {
  const shop = playedShop();
  const plan = { active: true, hold: false, script: shop.script };
  const gateway = await playGateway(context, plan);
  await rememberFirstOrder(page);
  plan.hold = true;
  await order(page, 'o2');
  await expect(page.locator('.aic-stop')).toBeVisible();
  await clearButton(page).click();
  plan.hold = false;
  await gateway.release();
  await expect(card(page)).toContainText('Gilead');
});

test('after Ask me first and New chat, the new chat\'s first order says nothing of cleared approvals', async ({
  page, context,
}) => {
  await playGateway(context, { active: true, script: playedShop().script });
  await rememberFirstOrder(page);
  await clearButton(page).click();
  await expect(page.locator('.aic-remembered[aria-live="polite"]')).toHaveText('Approvals cleared.');
  await page.locator('.aic-head .aic-round').first().click();
  await expect(page.locator('.aic-turn')).toHaveCount(0);
  await order(page, 'o2');
  await expect(card(page)).toContainText('Gilead');
  await expect(page.locator('.aic-remembered[aria-live="polite"]')).toHaveText('');
});

test('New chat takes the bar away, and the bar reads in Arabic', async ({ page, context }) => {
  await playGateway(context, { active: true, script: playedShop().script });
  await rememberFirstOrder(page, 'ar');
  await expect(page.locator('.aic-remembered p')).toHaveText('الإجراءات التي وافقت عليها دائمًا تُنفَّذ دون سؤالك.');
  await expect(page.locator('.aic-remembered button')).toHaveText('اسألني أولًا');
  await page.locator('.aic-head .aic-round').first().click();
  await expect(page.locator('.aic-turn')).toHaveCount(0);
  await expect(page.locator('.aic-remembered p')).toHaveCount(0);
});
