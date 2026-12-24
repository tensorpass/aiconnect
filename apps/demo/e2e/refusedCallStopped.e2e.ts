// An answer the visitor stopped after the conversation refused its only call, the gateway played: the model asks for a
// tool the shop does not offer, which the conversation refuses without showing it, as it refuses a call a rule of the
// site denies. The turn shows no tool, and the conversation keeps its question, the call and the refusal, so the next
// page after a reload shows each turn with what its model reads, the first question included.

import { expect, test } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';
import type { PlayedAnswer, PlayedPlan, PlayedRequest } from './playedGateway.ts';

const FIRST = 'Which book should I read?';
const REFUSED = 'Delete my account';
const FOLLOW_UP = 'What did I ask first?';
const REMEMBERED = 'You asked which book to read.';
const FORGOTTEN = 'I cannot see your first question.';

const asked = (request: PlayedRequest) => request.messages.flatMap((message) => (
  message.role === 'user' ? [String(message.content)] : []));

// The played model. It answers the first question, asks for a tool the shop does not offer for the second and holds
// its answer to the refusal until the visitor stops it, and answers the follow up from the questions it reads.
function playedShop() {
  const requests: PlayedRequest[] = [];
  const plan: PlayedPlan = {
    active: true,
    script(request): PlayedAnswer {
      requests.push(request);
      const last = String(request.messages.at(-1)!.content);
      if (last === REFUSED) {
        plan.hold = true;
        return { calls: [{ id: 'd1', name: 'delete_account', arguments: {} }] };
      }
      if (last === FOLLOW_UP) {
        return asked(request).includes(FIRST) ? REMEMBERED : FORGOTTEN;
      }
      return 'Try Piranesi.';
    },
  };
  return { plan, requests };
}

const CHAT_PAGE = `/?module=inline&approval=ask&siteKey=${SITE_KEY}`;

test('a turn stopped after its only call was refused keeps its own exchange, so the next page shows what its model '
  + 'reads', async ({ page, context }) => {
  const { plan, requests } = playedShop();
  await playGateway(context, plan);
  await signedIn(page);
  await page.goto(CHAT_PAGE);
  const box = page.getByRole('textbox', { name: 'Ask a question' });
  await box.fill(FIRST);
  await page.keyboard.press('Enter');
  await expect(page.locator('.aic-answer').last()).toHaveText('Try Piranesi.');
  // The request that carries the refusal, which the gateway holds.
  const refusal = page.waitForRequest((request) => request.url().endsWith('/v1/chat/completions')
    && (request.postData() ?? '').includes('"tool_call_id":"d1"'));
  await box.fill(REFUSED);
  await page.keyboard.press('Enter');
  await refusal;
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.aic-turn').last()).toContainText('Answer stopped');
  await expect(page.locator('.aic-tool')).toHaveCount(0);
  plan.hold = false;
  await page.reload();
  await expect(page.locator('.aic-question')).toContainText([FIRST, REFUSED]);
  await box.fill(FOLLOW_UP);
  await page.keyboard.press('Enter');
  await expect(page.locator('.aic-answer').last()).toHaveText(REMEMBERED);
  expect(asked(requests.at(-1)!)).toEqual([FIRST, REFUSED, FOLLOW_UP]);
});
