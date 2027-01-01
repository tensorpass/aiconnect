// A visitor approves a real bookshop order. Only the provider's HTTP answers and stored credential are fixtures.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CORS, streamed, streamedCalls } from './playedGateway.ts';
import type { PlayedRequest } from './playedGateway.ts';

const orders = (page: Page) => page.evaluate(
  async (path) => (await import(path) as { placedOrders: unknown[] }).placedOrders.length, '/src/shopTools.ts',
);

const headers = { ...CORS, 'content-type': 'text/event-stream' };

test.beforeEach(async ({ page, context }) => {
  await page.addInitScript(() => {
    localStorage.setItem('aiconnect:web-account', JSON.stringify({ account: 'openrouter', key: 'fixture' }));
  });
  await context.route('https://openrouter.ai/api/v1/models/**', (route) => route.fulfill({
    headers: CORS, json: { data: { architecture: { input_modalities: ['text'] } } },
  }));
});

test('a search refused at the first question explains how to sign in without offering a retry', async ({
  page, context,
}) => {
  await context.route('https://openrouter.ai/api/v1/chat/completions', (route) => route.fulfill({
    status: route.request().method() === 'OPTIONS' ? 204 : 401, headers: CORS,
  }));
  await page.goto('/?module=search&siteKey=');
  const question = page.getByRole('searchbox');
  await question.fill('Is SKU 4411 in stock?');
  await question.press('Enter');
  await expect(page.locator('.aic-error')).toHaveText('OpenRouter signed you out. Connect your AI again to sign in.');
  await expect(question).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Continue with OpenRouter' })).toBeVisible();
});

for (const [status, title] of [[200, 'Piranesi'], [503, 'Piranesi'], [401, 'Piranesi'], [401, 'Missing']] as const) {
  test(`an approved order for ${title} has an explanation after the provider answers ${status}`, async ({
    page, context,
  }) => {
    const followUps: unknown[] = [];
    await context.route('https://openrouter.ai/api/v1/chat/completions', (route) => {
      if (route.request().method() === 'OPTIONS') {
        return route.fulfill({ status: 204, headers: CORS });
      }
      const { messages } = route.request().postDataJSON() as PlayedRequest;
      const result = messages.find((message) => message.role === 'tool' && message.tool_call_id === 'o1');
      if (!result) {
        const call = { id: 'o1', name: 'place_order', arguments: { title } };
        return route.fulfill({ headers, body: streamedCalls({ calls: [call] }) });
      }
      followUps.push(result.content);
      return status === 200 ? route.fulfill({ headers, body: streamed('Your order is placed.') })
        : route.fulfill({ status, headers: CORS, json: { error: { message: 'Fixture provider refusal' } } });
    });

    await page.goto('/?module=inline&approval=ask&siteKey=');
    const question = page.getByRole('textbox', { name: 'Ask a question' });
    await question.fill('Order one ' + title);
    await question.press('Enter');
    const approve = page.getByRole('button', { name: 'Approve', exact: true });
    await expect(approve).toBeVisible();
    expect(await orders(page)).toBe(0);
    await approve.click();
    await expect.poll(() => followUps.length).toBe(1);
    const placed = title === 'Piranesi';
    expect(followUps[0]).toContain(placed ? '{"order":1,"title":"Piranesi","copies":1}' : 'Tool error:');

    if (status === 401) {
      await expect.poll(() => page.evaluate(() => localStorage.getItem('aiconnect:web-account') === null)).toBe(true);
      await expect(page.locator('.aic-tool')).toHaveCount(0);
      await expect(page.getByText(/OpenRouter signed you out/)).toBeVisible();
      const notice = page.locator('.aic-error');
      await expect(notice).toContainText(placed ? 'The site reported success' : 'Check the outcome');
      await expect(notice).not.toContainText(title);
      await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    } else {
      await expect(page.locator('.aic-tool[data-status="done"]')).toHaveCount(1);
      const outcome = status === 200 ? 'Your order is placed.' : 'OpenRouter is not answering right now.';
      await expect(page.locator(status === 200 ? '.aic-answer' : '.aic-error')).toContainText(outcome);
    }
    expect(await orders(page)).toBe(placed ? 1 : 0);
    expect(followUps).toHaveLength(1);
  });
}
