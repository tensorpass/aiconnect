// A page without a framework that writes its HTML again when the visitor clicks, as a shop does on Add to cart. The
// browser connects the new <aiconnect-chat> before it disconnects the old one, and the new chat goes on with the
// conversation all the same (ModuleElement.tsx).

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const ANSWER = 'The blue mug costs 12 EUR.';
const FIRST = 'How much is the blue mug?';
const SECOND = 'Is it in stock?';

// Opens a shop whose Add to cart button writes the page's HTML again, chat included, with a played wallet that
// answers each question at once.
async function openShop(page: Page, variant: string): Promise<Locator> {
  await page.addInitScript((content) => {
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: async (method: string, _params: unknown, onEvent?: (event: unknown) => void) => {
          if (method !== 'chat') {
            return { connected: true, providerName: 'Claude', model: 'claude-test' };
          }
          onEvent?.({ kind: 'text', delta: content });
          return { message: { role: 'assistant', content }, finishReason: 'stop', model: 'claude-test' };
        },
      },
    });
  }, ANSWER);
  await page.goto('/elements.html');
  await drawShop(page, variant);
  return page.locator('aiconnect-chat');
}

const drawShop = (page: Page, variant: string) => page.evaluate((form) => {
  let cart = 0;
  const draw = () => {
    document.body.innerHTML = `<p>Cart: ${cart}</p><button>Add to cart</button>
      <aiconnect-chat variant="${form}" system="You sell mugs."></aiconnect-chat>`;
    document.querySelector('button')!.addEventListener('click', () => {
      cart += 1;
      draw();
    });
  };
  draw();
}, variant);

async function ask(chat: Locator, question: string) {
  const field = chat.locator('.aic-field-input');
  await field.fill(question);
  await field.press('Enter');
}

const addToCart = async (page: Page) => {
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByText('Cart: 1')).toBeVisible();
};

test('a chat written again on a click keeps its conversation, and the questions asked after it', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const chat = await openShop(page, 'inline');
  await ask(chat, FIRST);
  await expect(chat.locator('.aic-answer')).toHaveText([ANSWER]);
  await addToCart(page);
  await expect(chat.locator('.aic-question')).toContainText([FIRST]);
  await ask(chat, SECOND);
  await expect(chat.locator('.aic-answer')).toHaveText([ANSWER, ANSWER]);
  await page.reload();
  await drawShop(page, 'inline');
  await expect(chat.locator('.aic-question')).toContainText([FIRST, SECOND]);
  expect(errors.filter((text) => text.includes('Two chats of this page'))).toEqual([]);
});

test('a popup left open is open again, with its conversation, once a click writes the page again', async ({ page }) => {
  const chat = await openShop(page, 'popup');
  await chat.locator('.aic-fab').click();
  await ask(chat, FIRST);
  await expect(chat.locator('.aic-answer')).toHaveText([ANSWER]);
  await addToCart(page);
  await expect(chat.locator('.aic-question')).toContainText([FIRST]);
  await expect(chat.locator('.aic-field-input')).toBeVisible();
});

test('a conversation the visitor cleared stays cleared once a click writes the page again', async ({ page }) => {
  const chat = await openShop(page, 'inline');
  await ask(chat, FIRST);
  await expect(chat.locator('.aic-answer')).toHaveText([ANSWER]);
  await chat.getByRole('button', { name: 'New chat' }).click();
  await expect(chat.locator('.aic-question')).toHaveCount(0);
  await addToCart(page);
  await expect(chat.locator('.aic-field-input')).toBeVisible();
  await expect(chat.locator('.aic-question')).toHaveCount(0);
});
