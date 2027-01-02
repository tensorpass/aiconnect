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
  await context.route('https://openrouter.ai/api/v1/chat/completions', (route) => route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status: 401, headers: CORS, json: { error: { code: 'invalid_api_key' } } }));
  await page.goto('/?module=search&siteKey=');
  const question = page.getByRole('searchbox');
  await question.fill('Is SKU 4411 in stock?');
  await question.press('Enter');
  await expect(page.locator('.aic-error')).toHaveText('OpenRouter signed you out. Connect your AI again to sign in.');
  await expect(question).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Continue with OpenRouter' })).toBeVisible();
});

async function withWallet(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('aiconnect:answers-with', 'web');
    const link = { connected: true, providerName: 'Book Wallet', model: 'm' };
    Object.assign(window, { aiwallet: {
      isAIWallet: true, host: 'extension', onLink: () => () => undefined,
      request: async (method: string) => method === 'status' ? link : {},
    } });
  });
}

test('an order stays with the selected wallet when the web account refuses the pending follow-up',
  async ({ page, context }) => {
    await withWallet(page);
    let release!: () => void;
    const selected = new Promise<void>((resolve) => { release = resolve; });
    let requests = 0;
    await context.route('https://openrouter.ai/api/v1/chat/completions', async (route) => {
      if (route.request().method() === 'OPTIONS') {
        return route.fulfill({ status: 204, headers: CORS });
      }
      requests += 1;
      if (requests === 1) {
        const call = { id: 'o1', name: 'place_order', arguments: { title: 'Piranesi' } };
        return route.fulfill({ headers, body: streamedCalls({ calls: [call] }) });
      }
      await selected;
      return route.fulfill({ status: 401, headers: CORS, json: { error: { code: 'invalid_api_key' } } });
    });
    await page.goto('/?module=inline&approval=ask&siteKey=');
    const field = page.getByRole('textbox', { name: 'Ask a question' });
    await field.fill('Order Piranesi');
    await field.press('Enter');
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    try {
      await expect.poll(() => requests).toBe(2);
      expect(await orders(page)).toBe(1);
      await page.getByRole('button', { name: 'Account', exact: true }).click();
      await page.getByRole('menuitemradio', { name: 'AI Wallet' }).click();
      await expect(page.locator('.aic-account')).toContainText('Answers with Book Wallet');
    } finally {
      release();
    }
    const notice = page.locator('.aic-error');
    await expect(notice).toContainText('OpenRouter signed you out. Your wallet is connected');
    await expect(notice).toContainText('The site reported success');
    await expect(notice).not.toContainText('Piranesi');
    await expect(page.locator('.aic-tool[data-status="done"]')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    expect(await orders(page)).toBe(1);
    expect(requests).toBe(2);
  });

for (const [status, title, second, wallet] of [
  [200, 'Piranesi'], [503, 'Piranesi'], [401, 'Piranesi'], [401, 'Missing'],
  [401, 'Piranesi', 'Missing'], [401, 'Missing', 'Piranesi'],
  [401, 'Piranesi', undefined, true],
] as const) {
  const titles = second ? [title, second] : [title];
  const fallback = wallet ? ' with a connected wallet' : '';
  test(`ordering ${titles.join(' and ')} has an explanation after HTTP ${status}${fallback}`, async ({
    page, context,
  }) => {
    if (wallet) {
      await withWallet(page);
    }
    const followUps: unknown[] = [];
    await context.route('https://openrouter.ai/api/v1/chat/completions', (route) => {
      if (route.request().method() === 'OPTIONS') {
        return route.fulfill({ status: 204, headers: CORS });
      }
      const { messages } = route.request().postDataJSON() as PlayedRequest;
      const results = messages.filter((message) => message.role === 'tool');
      const last = results.at(-1);
      if (last) {
        followUps.push(last.content);
      }
      if (results.length < titles.length) {
        const call = { id: 'o' + results.length, name: 'place_order', arguments: { title: titles[results.length] } };
        return route.fulfill({ headers, body: streamedCalls({ calls: [call] }) });
      }
      return status === 200 ? route.fulfill({ headers, body: streamed('Your order is placed.') })
        : route.fulfill({ status, headers: CORS, json: { error: { message: 'Fixture provider refusal' } } });
    });

    await page.goto('/?module=inline&approval=ask&siteKey=');
    const question = page.getByRole('textbox', { name: 'Ask a question' });
    await question.fill('Order ' + titles.join(' and '));
    await question.press('Enter');
    const approve = page.getByRole('button', { name: second ? 'Always approve in this chat' : 'Approve', exact: true });
    await expect(approve).toBeVisible();
    expect(await orders(page)).toBe(0);
    await approve.click();
    await expect.poll(() => followUps.length).toBe(titles.length);
    for (const [index, book] of titles.entries()) {
      const result = book === 'Piranesi' ? '{"order":1,"title":"Piranesi","copies":1}' : 'Tool error:';
      expect(followUps[index]).toContain(result);
    }

    if (status === 401) {
      await expect.poll(() => page.evaluate(() => localStorage.getItem('aiconnect:web-account') === null)).toBe(true);
      await expect(page.locator('.aic-tool')).toHaveCount(0);
      await expect(page.getByText(/OpenRouter signed you out/)).toBeVisible();
      const notice = page.locator('.aic-error');
      if (wallet) {
        await expect(notice).toContainText('Your wallet is connected');
        await expect(notice).not.toContainText('Connect your AI again');
      }
      const outcome = titles.includes('Missing') ? 'Check the outcome' : 'The site reported success';
      await expect(notice).toContainText(outcome);
      await expect(notice).not.toContainText(title);
      await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    } else {
      await expect(page.locator('.aic-tool[data-status="done"]')).toHaveCount(1);
      const outcome = status === 200 ? 'Your order is placed.' : 'OpenRouter is not answering right now.';
      await expect(page.locator(status === 200 ? '.aic-answer' : '.aic-error')).toContainText(outcome);
    }
    expect(await orders(page)).toBe(titles.includes('Piranesi') ? 1 : 0);
    expect(followUps).toHaveLength(titles.length);
  });
}
