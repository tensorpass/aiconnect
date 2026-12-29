// An answer that streams on a page the visitor had the browser translate. A translator takes each text node out of the
// page and puts <font> elements in its place, while React goes on writing into the node it drew: the next words never
// show, and bold closing over them makes React remove a node that is gone, which unmounts the site's whole page. The
// test does to the page what Google Translate does, with upper case standing for the translation.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

interface StreamWindow extends Window {
  __pushChunk?: (delta: string) => void;
  __finishStream?: () => void;
}

// A connected wallet whose chat streams the chunks the test pushes.
async function stubWallet(page: Page) {
  await page.addInitScript(() => {
    const win = window as StreamWindow;
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: async (method: string, _params: unknown, onEvent?: (event: unknown) => void) => {
          if (method !== 'chat') {
            return { connected: true, providerName: 'Test AI', model: 'test-model' };
          }
          onEvent?.({ kind: 'start', providerName: 'Test AI', model: 'test-model' });
          let text = '';
          await new Promise<void>((resolve) => {
            win.__pushChunk = (delta: string) => {
              text += delta;
              onEvent?.({ kind: 'text', delta });
            };
            win.__finishStream = () => resolve();
          });
          return { message: { role: 'assistant', content: text }, finishReason: 'stop', model: 'test-model' };
        },
      },
    });
  });
}

// Replaces each text node, and each one added later, with <font><font>TEXT</font></font>, except under translate="no".
function translatePage() {
  const translate = (root: Node) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    while (walker.nextNode()) {
      texts.push(walker.currentNode as Text);
    }
    for (const text of texts) {
      if (!text.data.trim() || text.parentElement?.closest('font, script, style, textarea, [translate=no]')) {
        continue;
      }
      const outer = document.createElement('font');
      const inner = outer.appendChild(document.createElement('font'));
      inner.textContent = text.data.toUpperCase();
      text.replaceWith(outer);
    }
  };
  translate(document.body);
  new MutationObserver((changes) => {
    for (const node of changes.flatMap((change) => [...change.addedNodes])) {
      if (node.isConnected) {
        translate(node.nodeType === Node.TEXT_NODE ? node.parentNode as Node : node);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
}

test('an answer streams whole on a translated page, and is open to the translator once it ends', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await stubWallet(page);
  await page.goto('/?module=inline');
  const field = page.getByRole('textbox', { name: 'Ask a question' });
  await field.waitFor();
  await page.evaluate(translatePage);
  await field.fill('Do you ship to France?');
  await page.locator('.aic-send').click();
  const push = (delta: string) => page.evaluate((chunk) => (window as StreamWindow).__pushChunk?.(chunk), delta);
  const answer = page.locator('.aic-answer');

  await push('Yes, we ship');
  await expect(answer).toHaveText(/yes, we ship/i);
  await push(' to France.\n\n**Standard:*');
  await expect(answer).toContainText('to France.', { ignoreCase: true });
  // The closing asterisk turns the run into bold, so React removes the text it drew.
  await push('* 5 euros');
  await expect(answer.locator('strong')).toHaveText('Standard:');
  await expect(answer).toContainText('5 euros');
  await page.evaluate(() => (window as StreamWindow).__finishStream?.());

  await expect(answer).not.toHaveAttribute('translate');
  await expect(page.locator('.aic-question')).toContainText('DO YOU SHIP TO FRANCE?');
  await expect(page.locator('.shop-name')).toHaveCount(1);
  expect(errors).toEqual([]);
});
