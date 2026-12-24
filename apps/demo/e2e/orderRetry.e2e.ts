// An answer that fails after the bookshop's tools ran, the gateway played: the order the visitor approved runs once
// across two failed tries and Try again, in the inline chat and in the search bar. A search that only read before the
// failure leaves Try again with the tools, so the order still runs. A new question after the failure, and the next
// page after a reload, read the order in the conversation.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';
import type { PlayedAnswer, PlayedPlan, PlayedRequest } from './playedGateway.ts';

const ORDER = { calls: [{ id: 'o1', name: 'place_order', arguments: { title: 'Piranesi' } }] };
const SEARCH = { calls: [{ id: 's1', name: 'search_books', arguments: { mood: 'calm' } }] };

// The played model, which answers each request by the last message it reads, and fails the request after the tool
// named `failsAfter` once it ran. Every request that reached the model is kept.
function playedShop(answers: Record<string, PlayedAnswer>, failsAfter: string) {
  const requests: PlayedRequest[] = [];
  const plan: PlayedPlan = {
    active: true,
    script(request) {
      requests.push(request);
      const last = request.messages.at(-1)!;
      const key = last.role === 'tool' ? `tool:${last.tool_call_id}` : String(last.content);
      plan.chatFails = key === failsAfter;
      return answers[key] ?? `No answer played for ${key}.`;
    },
  };
  return { plan, requests };
}

const placedOrders = (page: Page) => page.evaluate(
  async (path) => (await import(path) as { placedOrders: unknown[] }).placedOrders, '/src/shopTools.ts',
);

const retryButton = (page: Page) => page.locator('.aic-error').getByRole('button', { name: 'Try again' });

const roles = (request: PlayedRequest) => request.messages.map((message) => message.role);

// Each module's question field, and the region that is busy while an answer runs.
const FIELDS = { inline: '.aic-field-input', search: '.aic-search-input' };
const REGIONS = { inline: '.aic-log', search: '.aic-search-result' };

for (const module of ['inline', 'search'] as const) {
  test(`${module}: an order that ran before its answer failed runs once across two failed tries`, async ({
    page, context,
  }) => {
    const { plan, requests } = playedShop({ 'Order one Piranesi': ORDER, 'tool:o1': 'Your order 1 is placed.' },
      'Order one Piranesi');
    await playGateway(context, plan);
    await signedIn(page);
    await page.goto(`/?module=${module}&approval=ask&siteKey=${SITE_KEY}`);
    await page.locator(FIELDS[module]).fill('Order one Piranesi');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Always approve in this chat' }).click();
    await expect(retryButton(page)).toBeVisible();
    expect(await placedOrders(page)).toHaveLength(1);

    const failed = page.waitForResponse((response) => response.status() === 500);
    await retryButton(page).click();
    await failed;
    await expect(retryButton(page)).toBeVisible();
    expect(await placedOrders(page)).toHaveLength(1);
    plan.chatFails = false;
    await retryButton(page).click();
    await expect(page.locator(REGIONS[module])).toHaveAttribute('aria-busy', 'false');
    expect(await placedOrders(page)).toHaveLength(1);
    await expect(page.locator('.aic-answer').last()).toHaveText('Your order 1 is placed.');
    expect(requests).toHaveLength(2);
    expect(roles(requests[1])).toEqual(['system', 'user', 'assistant', 'tool']);
    expect(requests[1]).toHaveProperty('tools');
    expect(String(requests[1].messages.at(-1)!.content)).toMatch(/"order":1,"title":"Piranesi"/);
    await expect(page.locator('.aic-tool[data-status="done"]')).toHaveCount(1);
  });
}

test('a search that only read before the failure leaves Try again with the tools, and the order runs once', async ({
  page, context,
}) => {
  const { plan, requests } = playedShop({
    'Find a calm book and order it': SEARCH, 'tool:s1': ORDER, 'tool:o1': 'Your order 1 is placed.',
  }, 'Find a calm book and order it');
  await playGateway(context, plan);
  await signedIn(page);
  await page.goto(`/?module=inline&approval=ask&siteKey=${SITE_KEY}`);
  await page.getByRole('textbox', { name: 'Ask a question' }).fill('Find a calm book and order it');
  await page.keyboard.press('Enter');
  await expect(retryButton(page)).toBeVisible();
  expect(await placedOrders(page)).toHaveLength(0);
  plan.chatFails = false;
  await retryButton(page).click();
  await page.locator('.aic-approval[data-state="pending"]').getByRole('button', { name: 'Approve', exact: true })
    .click();
  await expect(page.locator('.aic-answer').last()).toHaveText('Your order 1 is placed.');
  expect(await placedOrders(page)).toHaveLength(1);
  expect(requests[1]).toHaveProperty('tools');
  expect(roles(requests[1])).toEqual(['system', 'user', 'assistant', 'tool']);
});

const FOLLOW_UP = { 'Order one Piranesi': ORDER, 'Did my order go through?': 'Order 1 is placed.' };

// Asks the question of the inline chat, whose order the visitor approves and whose answer then fails.
async function failedOrder(page: Page) {
  await page.goto(`/?module=inline&approval=ask&siteKey=${SITE_KEY}`);
  await page.getByRole('textbox', { name: 'Ask a question' }).fill('Order one Piranesi');
  await page.keyboard.press('Enter');
  await page.locator('.aic-approval[data-state="pending"]').getByRole('button', { name: 'Approve', exact: true })
    .click();
  await expect(retryButton(page)).toBeVisible();
}

test('a new question after the failure reads the order, which runs once', async ({ page, context }) => {
  const { plan, requests } = playedShop(FOLLOW_UP, 'Order one Piranesi');
  await playGateway(context, plan);
  await signedIn(page);
  await failedOrder(page);
  plan.chatFails = false;
  await page.getByRole('textbox', { name: 'Ask a question' }).fill('Did my order go through?');
  await page.keyboard.press('Enter');
  await expect(page.locator('.aic-answer').last()).toHaveText('Order 1 is placed.');
  await expect(retryButton(page)).toHaveCount(0);
  expect(await placedOrders(page)).toHaveLength(1);
  expect(roles(requests[1])).toEqual(['system', 'user', 'assistant', 'tool', 'user']);
  expect(String(requests[1].messages[3].content)).toMatch(/"order":1,"title":"Piranesi"/);
  await expect(page.locator('.aic-question')).toHaveText([/Order one Piranesi$/, /Did my order go through\?$/]);
});

test('the page after a reload takes back the turn whose order ran, and its model reads the order', async ({
  page, context,
}) => {
  const { plan, requests } = playedShop(FOLLOW_UP, 'Order one Piranesi');
  await playGateway(context, plan);
  await signedIn(page);
  await failedOrder(page);
  plan.chatFails = false;
  await page.reload();
  await expect(page.locator('.aic-question')).toHaveText([/Order one Piranesi$/]);
  await expect(page.locator('.aic-tool[data-status="done"]')).toHaveCount(1);
  await page.getByRole('textbox', { name: 'Ask a question' }).fill('Did my order go through?');
  await page.keyboard.press('Enter');
  await expect(page.locator('.aic-answer').last()).toHaveText('Order 1 is placed.');
  expect(await placedOrders(page)).toHaveLength(0);
  expect(roles(requests[1])).toEqual(['system', 'user', 'assistant', 'tool', 'user']);
  expect(String(requests[1].messages[3].content)).toMatch(/"order":1,"title":"Piranesi"/);
});
