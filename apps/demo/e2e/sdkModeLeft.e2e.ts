// SDK mode left while its answer runs, the gateway played: the switch to the chat hook takes the chat and its Stop
// button off the page, so it stops the answer as Stop does. No tool of the shop runs and nothing more is asked on the
// visitor's account.

import { expect, test } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';
import type { PlayedAnswer, PlayedPlan, PlayedRequest } from './playedGateway.ts';

const QUESTION = 'Find a calm book under 250 pages.';
const SEARCH = { calls: [{ id: 's1', name: 'search_books', arguments: { mood: 'calm', maxPages: 250 } }] };

// Whether the request carries the catalog's answer to the question asked in SDK mode.
const searched = (request: PlayedRequest) => request.messages.some((message) => message.content === QUESTION)
  && request.messages.at(-1)!.role === 'tool';

test('leaving SDK mode stops the answer it runs, so the catalog is not searched for it', async ({ page, context }) => {
  const requests: PlayedRequest[] = [];
  const plan: PlayedPlan = {
    active: true,
    hold: true,
    script(request): PlayedAnswer {
      requests.push(request);
      return request.messages.at(-1)!.role === 'tool' ? 'Try Gilead.' : SEARCH;
    },
  };
  const gateway = await playGateway(context, plan);
  await signedIn(page);
  await page.goto(`/?siteKey=${SITE_KEY}`);
  await page.getByRole('radio', { name: 'SDK mode' }).click();
  await page.getByRole('radio', { name: 'OpenAI SDK' }).click();
  const asked = page.waitForRequest((request) => request.url().endsWith('/v1/chat/completions')
    && request.method() === 'POST');
  const box = page.getByPlaceholder('A calm book for tonight');
  await box.fill(QUESTION);
  await page.getByRole('button', { name: 'Ask' }).click();
  await asked;
  await page.getByRole('radio', { name: 'Chat hook' }).click();
  await expect(page.getByText(QUESTION)).toHaveCount(0);
  plan.hold = false;
  await gateway.release();
  // The chat hook's own question takes two requests, so a run still going would have sent its catalog's result by
  // then.
  await box.fill('Which book should I read?');
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(page.locator('.answer')).toHaveText('Try Gilead.');
  expect(requests.filter(searched)).toHaveLength(0);
});
