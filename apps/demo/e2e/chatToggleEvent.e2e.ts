// The `aiconnect-toggle` event of <aiconnect-chat> (#1971). The chat announces each change of its open state: the
// visitor's, through the button, the close button and Escape, and a conversation that opens again on the next page
// with `restored` true, and the page's own, through `show()`, `hide()` and the `open` attribute, with `restored` false.
// Each change is announced once, a write that changes nothing announces nothing, and neither does an `open` written in
// the markup, an upgrade of the element or a change made while the element is out of the page. Moving the element in
// the page is silent too, but it unmounts and mounts the chat's React root, so a chat that opened again for a visitor
// who left it open can announce that restore a second time after the move. Every test records the events on the
// document, where the page's own scripts would listen, with the variant of the chat each came from.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

interface Toggle {
  open: boolean;
  restored: boolean;
}

type Recorded = Window & { toggles?: Toggle[]; sources?: (string | null)[] };

type Chat = HTMLElement & { show(): void; hide(): void };

// Records every event that reaches the document, from before the page's scripts run, and the variant of its target.
async function record(page: Page) {
  await page.addInitScript(() => {
    const seen: Toggle[] = [];
    const sources: (string | null)[] = [];
    (window as Recorded).toggles = seen;
    (window as Recorded).sources = sources;
    document.addEventListener('aiconnect-toggle', (event) => {
      seen.push((event as CustomEvent<Toggle>).detail);
      sources.push((event.target as Element).getAttribute('variant'));
    });
  });
}

const toggles = (page: Page) => page.evaluate(() => (window as Recorded).toggles ?? []);
const sources = (page: Page) => page.evaluate(() => (window as Recorded).sources ?? []);
const panel = (page: Page) => page.locator('aiconnect-chat[variant="panel"]');

// Waits for the page's script to define the element, which draws the chat's button.
async function ready(chat: Locator) {
  await expect(chat.locator('.aic-launcher')).toBeVisible();
}

// A played wallet that answers each question with the count of the questions it was sent, as keptConversation.e2e.ts.
async function playWallet(page: Page) {
  await page.addInitScript(() => {
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: async (method: string, params: { messages: { role: string }[] },
          onEvent?: (event: unknown) => void) => {
          if (method === 'status' || method === 'connect') {
            return { connected: true, providerName: 'Claude', model: 'claude-test' };
          }
          if (method !== 'chat') {
            return {};
          }
          const text = `You asked ${params.messages.filter((message) => message.role === 'user').length} questions.`;
          onEvent?.({ kind: 'start', providerName: 'Claude', model: 'claude-test' });
          onEvent?.({ kind: 'text', delta: text });
          return { message: { role: 'assistant', content: text }, finishReason: 'stop', model: 'claude-test' };
        },
      },
    });
  });
}

test('show() and hide() each announce one event, with restored false', async ({ page }) => {
  await record(page);
  await page.goto('/elements.html');
  const chat = panel(page);
  await ready(chat);
  await chat.evaluate((element: HTMLElement & { show(): void }) => element.show());
  await expect(chat.locator('.aic-panel')).toBeVisible();
  expect(await toggles(page)).toEqual([{ open: true, restored: false }]);
  await chat.evaluate((element: HTMLElement & { hide(): void }) => element.hide());
  await expect(chat.locator('.aic-panel')).toBeHidden();
  expect(await toggles(page)).toEqual([{ open: true, restored: false }, { open: false, restored: false }]);
  expect(await sources(page)).toEqual(['panel', 'panel']);
});

test('setAttribute and removeAttribute of open each announce one event', async ({ page }) => {
  await record(page);
  await page.goto('/elements.html');
  const chat = panel(page);
  await ready(chat);
  await chat.evaluate((element) => element.setAttribute('open', ''));
  await expect(chat.locator('.aic-panel')).toBeVisible();
  await chat.evaluate((element) => element.removeAttribute('open'));
  await expect(chat.locator('.aic-panel')).toBeHidden();
  expect(await toggles(page)).toEqual([{ open: true, restored: false }, { open: false, restored: false }]);
});

test('a write that changes nothing announces nothing, and each change after it one event', async ({ page }) => {
  await record(page);
  await page.goto('/elements.html');
  const chat = panel(page);
  await ready(chat);
  await chat.evaluate((element: Chat) => {
    // Closed already: nothing changes.
    element.hide();
    element.removeAttribute('open');
    element.toggleAttribute('open', false);
    // The first write opens the chat, the others leave it open.
    element.show();
    element.show();
    element.setAttribute('open', '');
    element.setAttribute('open', 'again');
    element.toggleAttribute('open', true);
  });
  expect(await toggles(page)).toEqual([{ open: true, restored: false }]);
  await chat.evaluate((element: Chat) => {
    element.hide();
    element.show();
  });
  expect(await toggles(page)).toEqual([
    { open: true, restored: false }, { open: false, restored: false }, { open: true, restored: false },
  ]);
});

test('the button, the close button and Escape each announce one event, as before', async ({ page }) => {
  await record(page);
  await page.goto('/elements.html');
  const chat = panel(page);
  await ready(chat);
  await chat.locator('.aic-launcher').click();
  await expect(chat.locator('.aic-panel')).toBeVisible();
  expect(await toggles(page)).toEqual([{ open: true, restored: false }]);
  await chat.locator('.aic-head').getByRole('button', { name: 'Close', exact: true }).click();
  await expect(chat.locator('.aic-panel')).toBeHidden();
  expect(await toggles(page)).toEqual([{ open: true, restored: false }, { open: false, restored: false }]);
  await chat.locator('.aic-launcher').click();
  await expect(chat.locator('.aic-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chat.locator('.aic-panel')).toBeHidden();
  expect(await toggles(page)).toEqual([
    { open: true, restored: false }, { open: false, restored: false },
    { open: true, restored: false }, { open: false, restored: false },
  ]);
  // The page's `open` after the visitor's change is the state the next page write is compared with.
  await chat.evaluate((element: HTMLElement & { show(): void }) => element.show());
  expect(await toggles(page)).toEqual([
    { open: true, restored: false }, { open: false, restored: false },
    { open: true, restored: false }, { open: false, restored: false },
    { open: true, restored: false },
  ]);
});

test('the popup that opens again on the next page announces one event, with restored true', async ({ page }) => {
  await playWallet(page);
  await record(page);
  await page.goto('/elements.html');
  const popup = page.locator('aiconnect-chat[variant="popup"]');
  await popup.locator('.aic-fab').click();
  await popup.getByRole('textbox', { name: 'Ask a question' }).fill('A calm book for tonight');
  await popup.getByRole('button', { name: 'Send' }).click();
  await expect(popup.locator('.aic-answer').last()).toHaveText('You asked 1 questions.');
  await page.reload();
  await expect(popup).toHaveAttribute('open', '');
  expect(await toggles(page)).toEqual([{ open: true, restored: true }]);
  expect(await sources(page)).toEqual(['popup']);
});

test('show() and hide() of the popup each announce one event, from the popup alone', async ({ page }) => {
  await record(page);
  await page.goto('/elements.html');
  const popup = page.locator('aiconnect-chat[variant="popup"]');
  await expect(popup.locator('.aic-fab')).toBeVisible();
  await popup.evaluate((element: Chat) => element.show());
  await expect(popup.locator('.aic-popup')).toBeVisible();
  expect(await toggles(page)).toEqual([{ open: true, restored: false }]);
  await popup.evaluate((element: Chat) => element.hide());
  await expect(popup.locator('.aic-popup')).toBeHidden();
  expect(await toggles(page)).toEqual([{ open: true, restored: false }, { open: false, restored: false }]);
  expect(await sources(page)).toEqual(['popup', 'popup']);
});

// A page whose markup holds the chat and no script, so the element waits, parsed and open, to be defined.
test('an open written in the markup announces nothing as the script upgrades the element', async ({ page }) => {
  await record(page);
  await page.route('/markup.html', (route) => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><aiconnect-chat variant="panel" open></aiconnect-chat>',
  }));
  await page.goto('/markup.html');
  expect(await page.evaluate(() => customElements.get('aiconnect-chat'))).toBeUndefined();
  await page.addScriptTag({ url: '/aiconnect-elements.js' });
  await expect(page.locator('.aic-panel')).toBeVisible();
  expect(await toggles(page)).toEqual([]);
  await page.locator('aiconnect-chat').evaluate((element: HTMLElement & { hide(): void }) => element.hide());
  expect(await toggles(page)).toEqual([{ open: false, restored: false }]);
});

test('an open written in the markup announces nothing when the script is defined first', async ({ page }) => {
  await record(page);
  await page.route('/markup.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><script src="/aiconnect-elements.js"></script>'
      + '<aiconnect-chat variant="popup" open></aiconnect-chat>',
  }));
  await page.goto('/markup.html');
  await expect(page.locator('.aic-popup')).toBeVisible();
  expect(await toggles(page)).toEqual([]);
});

test('an element that leaves the page and comes back announces only what the page does after', async ({ page }) => {
  await record(page);
  await page.goto('/elements.html');
  const chat = panel(page);
  await ready(chat);
  // Written while it is away, and taken as its state when it returns.
  await chat.evaluate((element: Chat) => {
    const parent = element.parentElement!;
    element.remove();
    element.show();
    parent.append(element);
  });
  await expect(chat.locator('.aic-panel')).toBeVisible();
  expect(await toggles(page)).toEqual([]);
  await chat.evaluate((element: Chat) => element.hide());
  expect(await toggles(page)).toEqual([{ open: false, restored: false }]);
  // Moved while closed and back at once, and a change after the move.
  await chat.evaluate((element: Chat) => {
    element.parentElement!.append(element);
    element.show();
  });
  expect(await toggles(page)).toEqual([{ open: false, restored: false }, { open: true, restored: false }]);
});

test('the inline form has no open state to announce', async ({ page }) => {
  await record(page);
  await page.goto('/elements.html');
  const inline = page.locator('aiconnect-chat[variant="inline"]');
  await expect(inline.getByRole('textbox', { name: 'Ask a question' })).toBeVisible();
  await inline.evaluate((element: HTMLElement & { show(): void; hide(): void }) => {
    element.show();
    element.hide();
  });
  expect(await toggles(page)).toEqual([]);
});

test('the event bubbles and leaves a shadow root', async ({ page }) => {
  await page.goto('/elements.html');
  await ready(panel(page));
  const seen = await page.evaluate(async () => {
    const outer = document.createElement('div');
    document.body.append(outer);
    const root = outer.attachShadow({ mode: 'open' });
    const chat = document.createElement('aiconnect-chat') as HTMLElement & { show(): void };
    chat.setAttribute('variant', 'panel');
    root.append(chat);
    const events: { target: string; open: boolean }[] = [];
    document.addEventListener('aiconnect-toggle', (event) => events.push({
      target: (event.target as Element).localName, open: (event as CustomEvent<Toggle>).detail.open,
    }));
    chat.show();
    return events;
  });
  // The document reads the event from the host of the shadow root, as it reads any composed event.
  expect(seen).toEqual([{ target: 'div', open: true }]);
});

// A listener that changes the state again inside its own event. The inner change is announced inside the outer
// dispatch, as any nested dispatchEvent is, so a listener placed after the one that closes the chat reads the close
// before the open that caused it. Both events are delivered, and the chat ends in the state of the last write.
test('a listener that closes the chat as it opens gets both events, the close first', async ({ page }) => {
  await record(page);
  await page.goto('/elements.html');
  const chat = panel(page);
  await ready(chat);
  const result = await chat.evaluate((element: HTMLElement & { show(): void; hide(): void }) => {
    const order: boolean[] = [];
    // Listener A closes the chat when it reads an opening.
    element.addEventListener('aiconnect-toggle', (event) => {
      if ((event as CustomEvent<Toggle>).detail.open) {
        element.hide();
      }
    });
    // Listener B records what it reads, in the order it reads it.
    element.addEventListener('aiconnect-toggle', (event) => order.push((event as CustomEvent<Toggle>).detail.open));
    element.show();
    return { order, open: element.hasAttribute('open') };
  });
  expect(result).toEqual({ order: [false, true], open: false });
  await expect(chat.locator('.aic-panel')).toBeHidden();
  expect(await toggles(page)).toEqual([{ open: false, restored: false }, { open: true, restored: false }]);
});

// The inline form has no open state, so its `open` is not announced, but the element keeps the attribute, and its
// remembered state follows it. A change made while inline is therefore not lost from the element, only not reported:
// the page that listens reads two openings with no closing between them.
test('a change made while the variant is inline is not announced', async ({ page }) => {
  await record(page);
  await page.goto('/elements.html');
  const chat = panel(page);
  await ready(chat);
  await chat.evaluate((element: Chat) => {
    element.show();
    element.setAttribute('variant', 'inline');
    element.hide();
    element.setAttribute('variant', 'panel');
    element.show();
  });
  expect(await toggles(page)).toEqual([{ open: true, restored: false }, { open: true, restored: false }]);
  expect(await chat.evaluate((element) => element.hasAttribute('open'))).toBe(true);
  await expect(chat.locator('.aic-panel')).toBeVisible();
});

// Pins what happens today, with no change of it intended: a chat the visitor left open opens again on the next page
// with `restored` true, and moving it in the page unmounts and mounts its React root, which restores the conversation
// again and announces the same event a second time. The move itself is silent, the second event is the restore's.
test('an open, restored popup that is moved announces its restore again', async ({ page }) => {
  await playWallet(page);
  await record(page);
  await page.goto('/elements.html');
  const popup = page.locator('aiconnect-chat[variant="popup"]');
  await popup.locator('.aic-fab').click();
  await popup.getByRole('textbox', { name: 'Ask a question' }).fill('A calm book for tonight');
  await popup.getByRole('button', { name: 'Send' }).click();
  await expect(popup.locator('.aic-answer').last()).toHaveText('You asked 1 questions.');
  await page.reload();
  await expect(popup).toHaveAttribute('open', '');
  expect(await toggles(page)).toEqual([{ open: true, restored: true }]);
  await popup.evaluate((element) => element.parentElement!.append(element));
  await expect.poll(() => toggles(page)).toEqual([{ open: true, restored: true }, { open: true, restored: true }]);
  await expect(popup).toHaveAttribute('open', '');
  await expect(popup.locator('.aic-popup')).toBeVisible();
});
