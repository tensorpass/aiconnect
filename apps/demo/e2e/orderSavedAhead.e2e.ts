// The page closed at each moment of an order, the gateway played: after the model asked for the order and before it
// ran, while it ran, and right after its result. The chat saves the model's answer that asks for tools before they
// run and each result as it returns, so the next page's model reads the order: a result it got reads as such, and a
// call whose result never came reads as interrupted with an unknown outcome, which the model checks before ordering
// again. The order runs once.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';
import type { PlayedAnswer, PlayedCall, PlayedPlan, PlayedRequest } from './playedGateway.ts';

const ORDER: PlayedCall = { id: 'o1', name: 'place_order', arguments: { title: 'Piranesi' } };
const SEARCH: PlayedCall = { id: 's1', name: 'search_books', arguments: { mood: 'calm' } };
const QUESTION = 'Order one Piranesi';
const FOLLOW_UP = 'Did my order go through?';
const AGAIN = 'Yes, order it again.';
const PLACED = 'Order 1 is placed.';
const UNKNOWN = 'I cannot tell whether order 1 went through. Shall I order it again?';
const INTERRUPTED = /This action was interrupted\. Its outcome is unknown; check before doing it again\./;

// The result the model read for the call `id`, or undefined when it read no such call.
const resultOf = (request: PlayedRequest, id: string) => request.messages.find(
  (message) => message.tool_call_id === id);

// The played model. It asks for `calls` for the question, and answers the follow up from the conversation it reads: a
// result of the order says it is placed, an interrupted one makes it ask before ordering again, and a model that reads
// no order places it again.
function playedShop(calls: PlayedCall[]) {
  const requests: PlayedRequest[] = [];
  const plan: PlayedPlan = {
    active: true,
    script(request): PlayedAnswer {
      requests.push(request);
      const last = request.messages.at(-1)!;
      if (last.role === 'tool') {
        return last.tool_call_id === 'o2' ? 'Your order 2 is placed.' : PLACED;
      }
      if (String(last.content) === QUESTION) {
        return { calls };
      }
      const order = resultOf(request, ORDER.id);
      if (String(last.content) === FOLLOW_UP && order) {
        return INTERRUPTED.test(String(order.content)) ? UNKNOWN : PLACED;
      }
      return { calls: [{ ...ORDER, id: 'o2' }] };
    },
  };
  return { plan, requests };
}

const SHOP_TOOLS = '/src/shopTools.ts';

const placedOrders = (page: Page) => page.evaluate(
  async (path) => (await import(path) as { placedOrders: unknown[] }).placedOrders.length, SHOP_TOOLS,
);

// The shop's tool `name` runs as it does, then its answer never comes back to the page, as a request whose server
// acted before the page closed.
const holdTool = (page: Page, name: string) => page.evaluate(async ({ path, held }) => {
  type Call = (name: string, args: unknown, options: unknown) => Promise<unknown>;
  const { shopTools } = await import(path) as { shopTools: { callTool: Call } };
  const run = shopTools.callTool.bind(shopTools);
  shopTools.callTool = async (called, args, options) => {
    const result = await run(called, args, options);
    return called === held ? new Promise(() => undefined) : result;
  };
}, { path: SHOP_TOOLS, held: name });

const CHAT_PAGE = `/?module=inline&approval=ask&siteKey=${SITE_KEY}`;

async function ask(page: Page, question: string) {
  await page.getByRole('textbox', { name: 'Ask a question' }).fill(question);
  await page.keyboard.press('Enter');
}

const approveOrder = (page: Page) => page.getByRole('button', { name: 'Always approve in this chat' }).click();

// The next page, after a reload, asks the follow up, whose request reads the order's call and the result `order`.
async function reloadAndFollowUp(page: Page, requests: PlayedRequest[], order: RegExp) {
  await page.reload();
  await expect(page.locator('.aic-question').first()).toHaveText(new RegExp(`${QUESTION}$`));
  await ask(page, FOLLOW_UP);
  await expect.poll(() => requests.some((request) => request.messages.at(-1)?.content === FOLLOW_UP)).toBe(true);
  const followUp = requests.findLast((request) => request.messages.at(-1)?.content === FOLLOW_UP)!;
  expect(followUp.messages.map((message) => message.role).slice(0, 3)).toEqual(['system', 'user', 'assistant']);
  expect(String(resultOf(followUp, ORDER.id)?.content)).toMatch(order);
  return followUp;
}

test('a page closed after the model asked for the order and before it ran tells the next model its outcome is '
  + 'unknown, and the order the visitor then confirms runs once', async ({ page, context }) => {
  const { plan, requests } = playedShop([ORDER]);
  await playGateway(context, plan);
  await signedIn(page);
  await page.goto(CHAT_PAGE);
  await ask(page, QUESTION);
  await expect(page.getByRole('button', { name: 'Always approve in this chat' })).toBeVisible();
  expect(await placedOrders(page)).toBe(0);
  await reloadAndFollowUp(page, requests, INTERRUPTED);
  await expect(page.locator('.aic-answer').last()).toHaveText(UNKNOWN);
  await ask(page, AGAIN);
  await approveOrder(page);
  await expect(page.locator('.aic-answer').last()).toHaveText('Your order 2 is placed.');
  expect(await placedOrders(page)).toBe(1);
});

test('a page closed while the order ran tells the next model its outcome is unknown', async ({ page, context }) => {
  const { plan, requests } = playedShop([ORDER]);
  await playGateway(context, plan);
  await signedIn(page);
  await page.goto(CHAT_PAGE);
  await holdTool(page, ORDER.name);
  await ask(page, QUESTION);
  await approveOrder(page);
  await expect.poll(() => placedOrders(page)).toBe(1);
  await expect(page.locator('.aic-tool[data-status="running"]')).toHaveCount(1);
  await reloadAndFollowUp(page, requests, INTERRUPTED);
  await expect(page.locator('.aic-answer').last()).toHaveText(UNKNOWN);
  expect(await placedOrders(page)).toBe(0);
});

test('a page closed right after the order\'s result, while the step\'s search ran, keeps the order for the next model',
  async ({ page, context }) => {
    const { plan, requests } = playedShop([ORDER, SEARCH]);
    await playGateway(context, plan);
    await signedIn(page);
    await page.goto(CHAT_PAGE);
    await holdTool(page, SEARCH.name);
    await ask(page, QUESTION);
    await approveOrder(page);
    await expect(page.locator('.aic-tool[data-status="done"]')).toHaveCount(1);
    expect(await placedOrders(page)).toBe(1);
    const followUp = await reloadAndFollowUp(page, requests, /"order":1,"title":"Piranesi"/);
    expect(String(resultOf(followUp, SEARCH.id)?.content)).toMatch(INTERRUPTED);
    await expect(page.locator('.aic-answer').last()).toHaveText(PLACED);
    expect(await placedOrders(page)).toBe(0);
  });
