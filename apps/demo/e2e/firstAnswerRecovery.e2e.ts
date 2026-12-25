// A visitor whose first free answer is unavailable signs in with TensorPass and receives that question's answer
// without typing it again. All five modules keep one question and make one signed-in request. Closing the first
// sign-in popup keeps the question for a retry. The gateway is played: no account, wallet or live AI is used.

import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { asVisitorBrowser, CORS, GATEWAY, playGateway, SITE_KEY } from './playedGateway.ts';
import type { PlayedRequest } from './playedGateway.ts';

const FORMS = ['panel', 'popup', 'inline', 'page', 'search'] as const;
type Form = (typeof FORMS)[number];
const QUESTION = 'A calm book for tonight';
const ANSWER = 'Try Piranesi.';

test.use({
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) '
    + 'Chrome/143.0.0.0 Safari/537.36',
});

// Refuse the anonymous trial, then answer with the existing played TensorPass sign-in and chat routes.
async function playFirstAnswer(context: BrowserContext): Promise<PlayedRequest[]> {
  const asked: PlayedRequest[] = [];
  await playGateway(context, {
    active: true, signIn: true,
    script: (request) => {
      asked.push(request);
      return ANSWER;
    },
  });
  await context.route(`${GATEWAY}/_plan/free/**`, (route) => (
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({ status: 403, headers: CORS,
        json: { error: { type: 'plan_error', code: 'plan_free_refused', message: 'Free answers unavailable.' } } })
  ));
  return asked;
}

async function openAndAsk(page: Page, form: Form) {
  await asVisitorBrowser(page);
  await page.goto(`/?module=${form}&siteKey=${SITE_KEY}`);
  if (form === 'panel' || form === 'page') {
    await page.locator('.aic-launcher').click();
  } else if (form === 'popup') {
    await page.locator('.aic-fab').click();
  }
  const field = form === 'search'
    ? page.getByRole('searchbox', { name: 'Ask this site' })
    : page.getByRole('textbox', { name: 'Ask a question' });
  await field.fill(QUESTION);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.locator('.aic-invite')).toContainText('Free answers are not available here.');
  await expect(page.locator('.aic-answer')).toHaveCount(0);
}

async function signIn(page: Page) {
  const opened = page.waitForEvent('popup');
  await page.locator('.aic-invite').getByRole('button', { name: 'Continue with TensorPass' }).click();
  return opened;
}

async function expectFirstAnswer(page: Page, asked: PlayedRequest[]) {
  await expect(page.locator('.aic-answer')).toHaveText(ANSWER);
  await expect(page.locator('.aic-account-model')).toHaveText('Quick');
  await expect(page.locator('.aic-invite')).toHaveCount(0);
  await expect(page.locator('.aic-error')).toHaveCount(0);
  expect(asked).toHaveLength(1);
  const questions = asked[0].messages.filter(({ role }) => role === 'user');
  expect(questions).toHaveLength(1);
  expect(JSON.stringify(questions[0].content)).toContain(QUESTION);
}

for (const form of FORMS) {
  test(`${form}: an unavailable first answer continues once after TensorPass sign-in`, async ({ page, context }) => {
    const asked = await playFirstAnswer(context);
    await openAndAsk(page, form);
    expect(asked).toHaveLength(0);
    const popup = await signIn(page);
    if (!popup.isClosed()) {
      await popup.waitForEvent('close');
    }
    await expectFirstAnswer(page, asked);
  });
}

for (const form of ['inline', 'popup'] as const) {
  test(`${form}: closing sign-in keeps the first question for a retry`, async ({ page, context }) => {
    const asked = await playFirstAnswer(context);
    // Only the first sign-in waits for the visitor. The retry uses playGateway's approved callback.
    await context.route(`${GATEWAY}/signin**`, (route) => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><title>Waiting for sign-in</title><p>Sign in to continue.</p>',
    }), { times: 1 });
    await openAndAsk(page, form);
    const first = await signIn(page);
    await expect(first).toHaveTitle('Waiting for sign-in');
    await first.close();
    // Headless Chromium does not return focus when its popup closes. The visitor returns to this page.
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.locator('.aic-invite').getByRole('button', { name: 'Continue with TensorPass' })).toBeEnabled();
    await expect(page.locator('.aic-question')).toHaveText(`Your question: ${QUESTION}`);
    expect(asked).toHaveLength(0);
    const retry = await signIn(page);
    if (!retry.isClosed()) {
      await retry.waitForEvent('close');
    }
    await expectFirstAnswer(page, asked);
    await expect(page.locator('.aic-question')).toHaveCount(1);
  });
}
