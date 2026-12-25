// The tool rows and the approval cards under forced colours, such as Windows High Contrast, read in Chromium's
// computed styles with forced colours emulated, the gateway played. Forced colours take every box shadow away and
// give every background the canvas colour, so each row and card draws its edge as an outline, the light of a running
// tool and of a stopped one keeps a dot in a colour of its own (turn.css), and a waiting card, a blocked one and a
// declined one keep a start edge of their own (approval.css). Reading the computed style catches a later rule that
// wins in the cascade.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { playGateway, signedIn, SITE_KEY } from './playedGateway.ts';
import type { PlayedAnswer, PlayedRequest } from './playedGateway.ts';

const SHOP_TOOLS = '/src/shopTools.ts';

// The played model: each visitor question and each tool result gets the answer the test gives it, and the
// classifier blocks every call.
function playedModel(answers: Record<string, PlayedAnswer>) {
  return (request: PlayedRequest): PlayedAnswer => {
    if (request.response_format) {
      return JSON.stringify({ allow: false, reason: 'You did not confirm this order.' });
    }
    const last = request.messages.at(-1)!;
    const key = last.role === 'tool' ? `tool:${last.tool_call_id}` : String(last.content);
    return answers[key] ?? `No answer played for ${key}.`;
  };
}

// The shop's tool `name` runs and never gives its result, so its row stays running until the visitor stops.
const holdTool = (page: Page, name: string) => page.evaluate(async ({ path, held }) => {
  type Call = (name: string, args: unknown, options: unknown) => Promise<unknown>;
  const { shopTools } = await import(path) as { shopTools: { callTool: Call } };
  const run = shopTools.callTool.bind(shopTools);
  shopTools.callTool = async (called, args, options) => {
    const result = await run(called, args, options);
    return called === held ? new Promise(() => undefined) : result;
  };
}, { path: SHOP_TOOLS, held: name });

async function ask(page: Page, question: string) {
  await page.getByRole('textbox', { name: 'Ask a question' }).fill(question);
  await page.keyboard.press('Enter');
}

// The outline of a row or a card, with the start edge of a card and the colours of a row's light and its dot.
function edgesOf(element: Locator) {
  return element.evaluate((node) => {
    const style = getComputedStyle(node);
    const light = node.querySelector('.aic-tool-light');
    return {
      outline: style.outlineStyle === 'none' ? 'none' : `${style.outlineWidth} ${style.outlineStyle}`,
      start: `${style.borderInlineStartStyle} ${style.borderInlineStartColor}`,
      surface: style.backgroundColor,
      ring: light ? getComputedStyle(light).borderTopStyle : '',
      dot: light ? getComputedStyle(light, '::before').backgroundColor : '',
    };
  });
}

test('under forced colours a running tool and a stopped one keep their edge and a dot of their own', async ({
  page, context,
}) => {
  const search = { id: 's1', name: 'search_books', arguments: { mood: 'calm' } };
  await playGateway(context, { active: true, script: playedModel({ 'A calm book': { calls: [search] } }) });
  await signedIn(page);
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto(`/?module=inline&siteKey=${SITE_KEY}`);
  await holdTool(page, 'search_books');

  await ask(page, 'A calm book');
  const running = await edgesOf(page.locator('.aic-tool[data-status="running"]'));
  await page.getByRole('button', { name: 'Stop' }).click();
  const stopped = await edgesOf(page.locator('.aic-tool[data-status="stopped"]'));

  for (const row of [running, stopped]) {
    expect(row.outline).not.toBe('none');
    expect(row.ring).not.toBe('none');
    expect(row.dot).not.toBe(row.surface);
  }
  expect(running.dot).not.toBe(stopped.dot);
});

test('under forced colours a waiting card, a blocked one and a declined one keep their outline and their own edge',
  async ({ page, context }) => {
    const order = (id: string) => ({ calls: [{ id, name: 'place_order', arguments: { title: 'Piranesi' } }] });
    await playGateway(context, {
      active: true,
      script: playedModel({
        'Order Piranesi': order('o1'),
        'tool:o1': 'You declined, so I did not order Piranesi.',
        'Order Piranesi again': order('o2'),
        'Order it anyway': order('o3'),
        'tool:o3': 'The check blocked the order.',
      }),
    });
    await signedIn(page);
    await page.emulateMedia({ forcedColors: 'active' });

    await page.goto(`/?module=inline&approval=ask&siteKey=${SITE_KEY}`);
    await ask(page, 'Order Piranesi');
    await page.locator('.aic-approval[data-state="pending"]').getByRole('button', { name: 'Decline' }).click();
    const declined = await edgesOf(page.locator('.aic-approval[data-state="declined"]'));
    await ask(page, 'Order Piranesi again');
    const waiting = await edgesOf(page.locator('.aic-approval[data-state="pending"]'));

    await page.goto(`/?module=inline&approval=auto&siteKey=${SITE_KEY}`);
    await ask(page, 'Order it anyway');
    const blocked = await edgesOf(page.locator('.aic-approval[data-state="blocked"]'));

    for (const card of [waiting, blocked, declined]) {
      expect(card.outline).not.toBe('none');
    }
    expect(new Set([waiting.start, blocked.start, declined.start]).size).toBe(3);
  });
