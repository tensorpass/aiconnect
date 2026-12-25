// A control that leaves the page once used hands the focus it held to the module's field, as Stop does
// (stopFocus.e2e.ts): a suggested question, Try again after a failed answer, Try again after the plans failed to
// load, a file's Remove, and the dictation bar's Cancel and Done. Each is pressed from the keyboard. The gateway of
// a signed in TensorPass account is played; the dictation hears Chromium's fake microphone and a played speech
// recognition that writes "A calm book".
//
// Send stays on the page but turns disabled once a question waits for the connection. A Send that held the focus
// hands it to the connection step under that question, and to none of its controls, so a second Enter on Send follows
// no link. A wallet whose check or window waits is played too, and on an iPhone Send is tapped. Continue with
// TensorPass leaves the step as its sign in starts, and hands the focus back to the step, then to the question box.

import { devices, expect, test } from '@playwright/test';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { asVisitorBrowser, GATEWAY, playFreeAnswers, playGateway, signedIn, SITE_KEY } from './playedGateway.ts';

const IPHONE = devices['iPhone 15'];

// Chromium's fake microphone, granted to the page, for the dictation.
test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  permissions: ['microphone'],
});

// Moves the focus to the control and presses Enter on it, as a keyboard visitor does.
async function pressFromKeyboard(control: Locator) {
  await control.focus();
  await expect(control).toBeFocused();
  await control.press('Enter');
}

async function ask(page: Page, field: Locator, question: string) {
  await field.fill(question);
  await field.press('Enter');
  await expect(page.locator('.aic-question, .aic-search-result').first()).toBeVisible();
}

test('a suggested question hands the focus to the question box and to the search bar', async ({ page }) => {
  await page.goto('/?module=inline');
  await pressFromKeyboard(page.locator('.aic-suggestion').first());
  await expect(page.locator('.aic-question')).toContainText('A calm book for tonight');
  await expect(page.locator('.aic-field-input')).toBeFocused();

  await page.goto('/?module=search');
  await pressFromKeyboard(page.locator('.aic-suggestion').first());
  await expect(page.locator('.aic-search-result')).toBeVisible();
  await expect(page.locator('.aic-search-input')).toBeFocused();
});

test('Try again after a failed answer hands the focus to the question box and to the search bar', async ({
  page, context,
}) => {
  const plan = { active: true, chatFails: true };
  await playGateway(context, plan);
  await signedIn(page);
  for (const [module, field] of [['inline', '.aic-field-input'], ['search', '.aic-search-input']]) {
    plan.chatFails = true;
    await page.goto(`/?module=${module}&siteKey=${SITE_KEY}`);
    await ask(page, page.locator(field), 'A calm book');
    const retry = page.locator('.aic-error').getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible();
    plan.chatFails = false;
    await pressFromKeyboard(retry);
    await expect(page.locator('.aic-answer')).toHaveText('Try Piranesi.');
    await expect(page.locator(field)).toBeFocused();
  }
});

test('Try again after the plans failed to load hands the focus to the question box', async ({ page, context }) => {
  const plan = { active: false, plansFail: true };
  await playGateway(context, plan);
  await signedIn(page);
  await page.goto(`/?module=inline&siteKey=${SITE_KEY}`);
  await ask(page, page.locator('.aic-field-input'), 'A calm book');
  const retry = page.locator('.aic-plan-offer').getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  plan.plansFail = false;
  await pressFromKeyboard(retry);
  await expect(page.locator('.aic-plan-price')).toHaveCount(3);
  await expect(page.locator('.aic-field-input')).toBeFocused();
});

test('a file\'s Remove hands the focus to the question box', async ({ page, context }) => {
  await playGateway(context, { active: true });
  await signedIn(page);
  await page.goto(`/?module=inline&attachments&siteKey=${SITE_KEY}`);
  await page.locator('.aic-composer input[type="file"]').setInputFiles({
    name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Books I liked: Piranesi.'),
  });
  await pressFromKeyboard(page.getByRole('button', { name: 'Remove notes.txt' }));
  await expect(page.locator('.aic-chip')).toHaveCount(0);
  await expect(page.locator('.aic-field-input')).toBeFocused();
});

test.describe('dictation', () => {
  // The browser's speech recognition, played: it hears "A calm book" and ends when asked.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      class PlayedRecognition {
        lang = '';
        continuous = false;
        interimResults = false;
        onresult: ((event: unknown) => void) | null = null;
        onerror: ((event: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        start() {
          const results = { length: 1, 0: { isFinal: true, 0: { transcript: 'A calm book' } } };
          setTimeout(() => this.onresult?.({ results }));
        }
        stop() {
          setTimeout(() => this.onend?.());
        }
        abort() {
          setTimeout(() => this.onend?.());
        }
      }
      Object.assign(window, { SpeechRecognition: PlayedRecognition, webkitSpeechRecognition: PlayedRecognition });
    });
  });

  for (const [module, field] of [['inline', '.aic-field-input'], ['search', '.aic-search-input']]) {
    test(`${module}: Cancel and Done hand the focus to the field`, async ({ page, context }) => {
      await playGateway(context, { active: true });
      await signedIn(page);
      await page.goto(`/?module=${module}&attachments&siteKey=${SITE_KEY}`);
      const dictate = page.getByRole('button', { name: 'Dictate' });

      await dictate.click();
      await expect(page.locator('.aic-dictation-words')).toHaveText('A calm book');
      await pressFromKeyboard(page.getByRole('button', { name: 'Cancel', exact: true }));
      await expect(page.locator('.aic-dictation')).toHaveCount(0);
      await expect(page.locator(field)).toBeFocused();
      await expect(page.locator(field)).toHaveValue('');

      await dictate.click();
      await expect(page.locator('.aic-dictation-words')).toHaveText('A calm book');
      await pressFromKeyboard(page.getByRole('button', { name: 'Done' }));
      await expect(page.locator(field)).toHaveValue('A calm book');
      await expect(page.locator(field)).toBeFocused();
    });
  }
});

// The element that holds the focus, followed into shadow roots, as its tag and words.
function deepestFocus(page: Page) {
  return page.evaluate(() => {
    let element = document.activeElement;
    while (element?.shadowRoot?.activeElement) {
      element = element.shadowRoot.activeElement;
    }
    return `${element?.tagName} ${element?.getAttribute('aria-label') ?? element?.textContent?.trim()}`;
  });
}

// A wallet whose window stays open, so the connection step shows no control of its own.
async function walletThatWaits(page: Page) {
  await page.addInitScript(() => {
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: (method: string) => (method === 'connect'
          ? new Promise(() => undefined)
          : Promise.resolve(method === 'status' ? { connected: false } : {})),
      },
    });
  });
}

// No test of a waiting question needs a host outside the demo.
async function onlyTheDemo(context: BrowserContext) {
  await context.route((url) => url.hostname !== 'localhost', (route) => route.abort());
}

const PAGES = [
  { name: 'the React inline chat', address: '/?module=inline', chat: '.aic-inline' },
  { name: '<aiconnect-chat>', address: '/elements.html', chat: 'aiconnect-chat[variant="inline"]' },
];

test.describe('a second Enter after Send', () => {
  test.beforeEach(({ context }) => onlyTheDemo(context));

  for (const { name, address, chat: selector } of PAGES) {
    for (const [press, wait] of [['Enter', 150], ['Enter', 400], ['a click', 150]] as const) {
      test(`Enter ${wait} ms after ${press} on Send opens no page from ${name}`, async ({ page, context }) => {
        let opened = 0;
        context.on('page', () => {
          opened += 1;
        });
        await page.goto(address);
        const chat = page.locator(selector);
        const send = chat.getByRole('button', { name: 'Send' });
        await expect(chat.locator('.aic-connect-card')).toBeVisible();
        await chat.locator('.aic-field-input').fill('A calm book');
        await (press === 'Enter' ? send.press('Enter') : send.click());
        await page.waitForTimeout(wait);
        await page.keyboard.press('Enter');
        // The time a page takes to open.
        await page.waitForTimeout(500);
        expect(opened).toBe(0);

        // The store link still opens for a visitor who goes to it.
        await page.keyboard.press('Tab');
        await expect(chat.locator('.aic-turn').getByRole('link', { name: 'Add to Chrome' })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect.poll(() => opened).toBe(1);
      });
    }
  }
});

test.describe('Send, once its question waits for the connection', () => {
  test.beforeEach(({ context }) => onlyTheDemo(context));

  for (const { name, address, chat: selector } of PAGES) {
    test(`Send hands the focus to the connection step of ${name}`, async ({ page }) => {
      await page.goto(address);
      const chat = page.locator(selector);
      const field = chat.locator('.aic-field-input');
      const send = chat.getByRole('button', { name: 'Send' });
      await expect(chat.locator('.aic-suggestions, .aic-connect-card').first()).toBeVisible();
      await field.fill('A calm book');
      // <aiconnect-chat> takes attachments, so its box may have other buttons before Send.
      await send.focus();
      await page.keyboard.press('Enter');

      const step = chat.getByRole('group', { name: 'Connect your AI' });
      const install = step.getByRole('link').first();
      await expect(send).toBeDisabled();
      await expect(step).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(install).toBeFocused();
      expect(await deepestFocus(page)).toBe('A Add to Chrome');
      await page.keyboard.press('Tab');
      await expect(step.getByRole('button', { name: 'Sign in with OpenRouter' })).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(install).toBeFocused();
      // The step is no stop of its own: Shift and Tab leave it for the control before it.
      await page.keyboard.press('Shift+Tab');
      await expect(chat.getByRole('button', { name: 'New chat' })).toBeFocused();

      // The chat holds no Tab: it goes on through the chat to the page's next control.
      await chat.evaluate((element) => element.closest('.aic-module, aiconnect-chat')!
        .after(Object.assign(document.createElement('button'), { textContent: 'After the chat' })));
      const stops: string[] = [];
      while (stops.length < 10 && stops.at(-1) !== 'BUTTON After the chat') {
        await page.keyboard.press('Tab');
        stops.push(await deepestFocus(page));
      }
      expect(stops.at(0)).toBe('A Add to Chrome');
      expect(stops.at(-1)).toBe('BUTTON After the chat');

      // A second question stays in the box, and the one that waits keeps its place.
      await field.fill('A short book');
      await field.press('Enter');
      await expect(field).toBeFocused();
      await expect(field).toHaveValue('A short book');
      await expect(chat.locator('.aic-question')).toHaveText('Your question: A calm book');
    });

    test(`Send leaves the focus on the waiting step of ${name} while the wallet's window is open`, async ({ page }) => {
      await walletThatWaits(page);
      await page.goto(address);
      const chat = page.locator(selector);
      const field = chat.locator('.aic-field-input');
      const send = chat.getByRole('button', { name: 'Send' });
      await expect(chat.locator('.aic-note')).toBeVisible();
      await field.fill('A calm book');
      await send.focus();
      await page.keyboard.press('Enter');
      await expect(send).toBeDisabled();
      const step = chat.getByRole('group', { name: 'Connect your AI' });
      await expect(chat.locator('.aic-note-title')).toHaveText('Continue in AI Wallet');
      await expect(step).toBeFocused();
      await expect(field).not.toBeFocused();
      // The step shows no control, so Tab goes on to the question box's row.
      await page.keyboard.press('Tab');
      await expect(chat.locator('.aic-composer :focus')).toHaveCount(1);
    });
  }
});

// A wallet that answers the page's first check when the test lets it, as one that approved the site earlier.
async function walletThatAnswersLater(page: Page) {
  await page.addInitScript(() => {
    const link = { connected: true, providerName: 'Claude', model: 'claude-test' };
    let answer: (status: unknown) => void = () => undefined;
    const status = new Promise((resolve) => {
      answer = resolve;
    });
    Object.assign(window, {
      answerCheck: () => answer(link),
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: async (method: string, _params: unknown, onEvent?: (event: unknown) => void) => {
          if (method === 'status') {
            return status;
          }
          if (method !== 'chat') {
            return {};
          }
          const content = 'Try Piranesi.';
          onEvent?.({ kind: 'start', providerName: 'Claude', model: 'claude-test' });
          onEvent?.({ kind: 'text', delta: content });
          return { message: { role: 'assistant', content }, finishReason: 'stop', model: 'claude-test' };
        },
      },
    });
  });
}

test.describe('Send before the wallet check ends', () => {
  test.beforeEach(({ context }) => onlyTheDemo(context));

  test('the waiting step takes the focus, and Tab reaches its controls once they show', async ({ page }) => {
    // A stopped clock holds the check for a wallet that is not there.
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    await page.goto('/?module=inline');
    const chat = page.locator('.aic-inline');
    await chat.locator('.aic-field-input').fill('A calm book');
    await chat.getByRole('button', { name: 'Send' }).press('Enter');
    await expect(chat.getByRole('group', { name: 'Connect your AI' })).toBeFocused();
    await expect(chat.locator('.aic-connect-card')).toHaveCount(0);

    await page.clock.runFor(10_000);
    const install = chat.locator('.aic-turn .aic-connect-card').getByRole('link').first();
    await expect(install).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(install).toBeFocused();
  });

  test('the question box takes the focus from the step that leaves as the wallet answers', async ({ page }) => {
    await walletThatAnswersLater(page);
    await page.goto('/?module=inline');
    const chat = page.locator('.aic-inline');
    const field = chat.locator('.aic-field-input');
    await field.fill('A calm book');
    await chat.getByRole('button', { name: 'Send' }).press('Enter');
    await expect(chat.getByRole('group', { name: 'Connect your AI' })).toBeFocused();
    await page.evaluate(() => (window as unknown as { answerCheck: () => void }).answerCheck());
    await expect(chat.locator('.aic-answer')).toHaveText('Try Piranesi.');
    await expect(field).toBeFocused();
  });

  for (const left of ['for another control', 'for the page\'s own text']) {
    test(`a visitor who left the step ${left} is not brought back as the wallet answers`, async ({ page }) => {
      await walletThatAnswersLater(page);
      await page.goto('/?module=inline');
      const chat = page.locator('.aic-inline');
      await chat.locator('.aic-field-input').fill('A calm book');
      await chat.getByRole('button', { name: 'Send' }).press('Enter');
      const step = chat.getByRole('group', { name: 'Connect your AI' });
      await expect(step).toBeFocused();
      const newChat = chat.getByRole('button', { name: 'New chat' });
      await (left === 'for another control' ? newChat.focus() : step.blur());
      await page.evaluate(() => (window as unknown as { answerCheck: () => void }).answerCheck());
      await expect(chat.locator('.aic-answer')).toHaveText('Try Piranesi.');
      await expect(left === 'for another control' ? newChat : page.locator('body')).toBeFocused();
    });
  }
});

test.describe('the focus around a waiting question', () => {
  test.beforeEach(({ context }) => onlyTheDemo(context));

  test('a question sent while the focus is elsewhere leaves it there', async ({ page }) => {
    await page.goto('/elements.html');
    const chat = page.locator('aiconnect-chat[variant="inline"]');
    await expect(chat.locator('.aic-connect-card')).toBeVisible();
    await chat.locator('.aic-field-input').fill('A calm book');
    const elsewhere = page.locator('aiconnect-search input[type="search"]');
    await elsewhere.focus();
    // The page's own script submits the box, so nothing moves the focus to Send first.
    await chat.locator('.aic-composer').evaluate((form: HTMLFormElement) => form.requestSubmit());
    await expect(chat.locator('.aic-question')).toHaveText('Your question: A calm book');
    await expect(chat.getByRole('button', { name: 'Send' })).toBeDisabled();
    await expect(elsewhere).toBeFocused();
  });

  test('Enter in the question box keeps the focus there', async ({ page }) => {
    await page.goto('/?module=inline');
    const field = page.locator('.aic-field-input');
    await expect(page.locator('.aic-connect-card')).toBeVisible();
    await field.fill('A calm book');
    await field.press('Enter');
    await expect(page.locator('.aic-question')).toHaveText('Your question: A calm book');
    await expect(field).toBeFocused();
  });

  test('Send passes over the image of the question to the connection step', async ({ page }) => {
    await page.goto('/elements.html');
    const chat = page.locator('aiconnect-chat[variant="inline"]');
    await expect(chat.locator('.aic-connect-card')).toBeVisible();
    // The chat redraws an image it takes, so the browser draws one it can decode.
    const png = await page.evaluate(() => Object.assign(document.createElement('canvas'), { width: 8, height: 8 })
      .toDataURL('image/png').split(',')[1]);
    await chat.locator('.aic-composer input[type="file"]').setInputFiles({
      name: 'shelf.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
    });
    const send = chat.getByRole('button', { name: 'Send' });
    await expect(send).toBeEnabled();
    await send.focus();
    await page.keyboard.press('Enter');
    await expect(chat.locator('.aic-turn .aic-chip-open')).toBeVisible();
    await expect(chat.getByRole('group', { name: 'Connect your AI' })).toBeFocused();
  });
});

// Signs in from the keyboard under a question that waits, on a page whose free answers ended. The sign in waits on
// TensorPass's page until the test approves it.
async function continueWithTensorPass(page: Page, { address, chat: selector }: typeof PAGES[number]) {
  const context = page.context();
  await playGateway(context, { active: true, signIn: true });
  await playFreeAnswers(context, { left: 0 });
  let approve = () => {};
  const approved = new Promise<void>((resolve) => {
    approve = resolve;
  });
  await context.route(`${GATEWAY}/signin?*`, async (route) => {
    await approved;
    await route.fallback();
  });
  // The plain HTML page takes the site key on its script tag, as stopFocus.e2e.ts gives it.
  await context.route((url) => url.pathname === '/elements.html', async (route) => {
    const html = await (await route.fetch()).text();
    await route.fulfill({ contentType: 'text/html',
      body: html.replace('<script src=', `<script data-site-key="${SITE_KEY}" src=`) });
  });
  await asVisitorBrowser(page);
  await page.goto(`${address}${address.includes('?') ? '&' : '?'}siteKey=${SITE_KEY}`);
  const chat = page.locator(selector);
  const field = chat.locator('.aic-field-input');
  await field.fill('A calm book');
  await field.press('Enter');
  await expect(chat.locator('.aic-pending-step .aic-invite')).toBeVisible();
  // The page loaded again knows its free answers ended, so Send leaves the question waiting at once.
  await page.reload();
  await expect(chat.locator('.aic-invite')).toBeVisible();
  await field.fill('A calm book');
  await chat.getByRole('button', { name: 'Send' }).press('Enter');
  const step = chat.getByRole('group', { name: 'Connect your AI' });
  await expect(step).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(step.getByRole('button', { name: 'Continue with TensorPass' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(step).toContainText('Continue in the TensorPass window');
  return { chat, field, step, approve };
}

test.describe('Continue with TensorPass under a waiting question', () => {
  // A desktop Chrome's user agent, since a browser a program drives gets no free answer.
  test.use({ userAgent: devices['Desktop Chrome'].userAgent });

  for (const form of PAGES) {
    test(`the step, then the question box, takes the focus in ${form.name}`, async ({ page }) => {
      const { chat, field, step, approve } = await continueWithTensorPass(page, form);
      await expect(step).toBeFocused();
      approve();
      await expect(chat.locator('.aic-answer')).toHaveText('Try Piranesi.');
      await expect(field).toBeFocused();
    });

    test(`a visitor who moves on during the sign in keeps their place in ${form.name}`, async ({ page }) => {
      const { chat, approve } = await continueWithTensorPass(page, form);
      const newChat = chat.getByRole('button', { name: 'New chat' });
      await newChat.focus();
      approve();
      await expect(chat.locator('.aic-answer')).toHaveText('Try Piranesi.');
      await expect(newChat).toBeFocused();
    });
  }
});

// Makes Send lose the focus the moment it is written disabled, as a browser may, and then `taken` runs. Chromium
// itself takes the focus only later.
async function blurAsSendIsDisabled(send: Locator, taken?: 'the search bar takes the focus') {
  await send.evaluate((button: HTMLButtonElement, other) => {
    const write = button.setAttribute.bind(button);
    button.setAttribute = (name, value) => {
      write(name, value);
      if (name === 'disabled') {
        button.blur();
        if (other) {
          document.querySelector('aiconnect-search')!.shadowRoot!.querySelector<HTMLElement>('input')!.focus();
        }
      }
    };
  }, taken);
}

test.describe('a browser that takes the focus off a disabled button at once', () => {
  test.beforeEach(({ context }) => onlyTheDemo(context));

  test('Send still hands the focus it held to the connection step', async ({ page }) => {
    await page.goto('/elements.html');
    const chat = page.locator('aiconnect-chat[variant="inline"]');
    await expect(chat.locator('.aic-connect-card')).toBeVisible();
    await chat.locator('.aic-field-input').fill('A calm book');
    const send = chat.getByRole('button', { name: 'Send' });
    await blurAsSendIsDisabled(send);
    await send.press('Enter');
    await expect(chat.getByRole('group', { name: 'Connect your AI' })).toBeFocused();
  });

  test('a control that takes the focus meanwhile keeps it', async ({ page }) => {
    await page.goto('/elements.html');
    const chat = page.locator('aiconnect-chat[variant="inline"]');
    await expect(chat.locator('.aic-connect-card')).toBeVisible();
    await chat.locator('.aic-field-input').fill('A calm book');
    const send = chat.getByRole('button', { name: 'Send' });
    await blurAsSendIsDisabled(send, 'the search bar takes the focus');
    await send.press('Enter');
    await expect(send).toBeDisabled();
    await expect(page.locator('aiconnect-search input[type="search"]')).toBeFocused();
  });
});

test.describe('a waiting question on an iPhone', () => {
  // Phones are emulated in Chromium, whatever browser the device list names.
  test.use({
    userAgent: IPHONE.userAgent, viewport: IPHONE.viewport, deviceScaleFactor: IPHONE.deviceScaleFactor,
    isMobile: IPHONE.isMobile, hasTouch: IPHONE.hasTouch,
  });

  test.beforeEach(({ context }) => onlyTheDemo(context));

  test('a tap on Send hands the focus to the connection step, which opens no keyboard', async ({ page }) => {
    await page.goto('/?module=inline');
    const chat = page.locator('.aic-inline');
    await expect(chat.locator('.aic-connect-card')).toBeVisible();
    await chat.locator('.aic-field-input').fill('A calm book');
    await chat.getByRole('button', { name: 'Send' }).tap();
    await expect(chat.getByRole('group', { name: 'Connect your AI' })).toBeFocused();
  });

  test('a tap on Send leaves the question box unfocused while the wallet\'s window is open', async ({ page }) => {
    await walletThatWaits(page);
    await page.goto('/?module=inline');
    const chat = page.locator('.aic-inline');
    const field = chat.locator('.aic-field-input');
    await expect(chat.locator('.aic-note')).toBeVisible();
    await field.fill('A calm book');
    await chat.getByRole('button', { name: 'Send' }).tap();
    await expect(chat.locator('.aic-note-title')).toHaveText('Continue in AI Wallet');
    await expect(chat.getByRole('group', { name: 'Connect your AI' })).toBeFocused();
    await expect(field).not.toBeFocused();
  });
});
