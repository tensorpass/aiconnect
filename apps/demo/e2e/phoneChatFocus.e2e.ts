// The keyboard in the side panel and the popup on a phone, where they cover the whole screen. Tab and Shift and Tab go
// round the chat and never reach the page hidden behind it, and that page is inert, so a screen reader leaves it out
// too, as behind the full page mode. On a wider screen the page beside the chat stays usable, so Tab goes on to it. A
// chat that comes to cover the screen while the focus is on the page, as one open from the start, takes the focus.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const PHONE = { width: 390, height: 844 };
const COMPUTER = { width: 1280, height: 800 };
const PRESSES = 10;

const FORMS = [
  { form: 'panel', button: '.aic-launcher', layer: '.aic-panel' },
  { form: 'popup', button: '.aic-fab', layer: '.aic-popup' },
];

// A site's page with the Web Component between two buttons of its own.
async function openSite(page: Page, chat: string) {
  await page.route('/site.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">'
      + `<button>Before</button>${chat}<button>After</button><script src="/aiconnect-elements.js"></script>`,
  }));
  await page.goto('/site.html');
}

// Whether the focus is in the chat, through the shadow root of a Web Component too.
const holdsFocus = (page: Page, layer: string) => page.locator(layer).evaluate((node) => node.matches(':focus-within'));

async function expectFocusKept(page: Page, layer: string) {
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let press = 1; press <= PRESSES; press += 1) {
      await page.keyboard.press(key);
      expect(await holdsFocus(page, layer), `${key} ${press}`).toBe(true);
    }
  }
}

for (const { form, button, layer } of FORMS) {
  test(`${form}: on a phone, Tab stays in the chat, which gives the focus back to its button`, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto(`/?module=${form}&attachments`);
    await page.locator(button).click();
    await expect(page.locator(layer)).toHaveAttribute('aria-modal', 'true');
    await expectFocusKept(page, layer);
    await page.keyboard.press('Escape');
    await expect(page.locator(layer)).toBeHidden();
    await expect(page.locator(button)).toBeFocused();
  });

  test(`${form}: the Web Component keeps Tab in the chat on a phone`, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openSite(page, `<aiconnect-chat variant="${form}" credit></aiconnect-chat>`);
    await page.locator(button).click();
    await expect(page.locator(layer)).toHaveAttribute('aria-modal', 'true');
    await expectFocusKept(page, layer);
  });

  test(`${form}: on a computer, Tab goes on to the page beside the chat`, async ({ page }) => {
    await page.setViewportSize(COMPUTER);
    await openSite(page, `<aiconnect-chat variant="${form}"></aiconnect-chat>`);
    await page.locator(button).click();
    await expect(page.locator(layer)).toBeVisible();
    await expect(page.locator(layer)).not.toHaveAttribute('aria-modal');
    const after = page.getByRole('button', { name: 'After' });
    await expect(async () => {
      await page.keyboard.press('Tab');
      await expect(after).toBeFocused({ timeout: 50 });
    }).toPass();
  });

  test(`${form}: a window narrowed around the open chat moves the focus from the page into it`, async ({ page }) => {
    await page.setViewportSize(COMPUTER);
    await openSite(page, `<aiconnect-chat variant="${form}"></aiconnect-chat>`);
    await page.locator(button).click();
    await page.getByRole('button', { name: 'Before' }).focus();
    await page.setViewportSize(PHONE);
    await expect(page.locator(layer)).toHaveAttribute('aria-modal', 'true');
    await expect.poll(() => holdsFocus(page, layer)).toBe(true);
    await page.setViewportSize(COMPUTER);
    await expect(page.locator(layer)).not.toHaveAttribute('aria-modal');
  });
}

for (const { form, viewport } of [
  { form: 'panel', viewport: PHONE }, { form: 'popup', viewport: PHONE }, { form: 'page', viewport: COMPUTER },
]) {
  test(`${form}: a chat open from the start over the whole screen takes the focus`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openSite(page, `<aiconnect-chat variant="${form}" open hide-launcher></aiconnect-chat>`);
    await expect.poll(() => holdsFocus(page, `.aic-${form}`)).toBe(true);
    await expectFocusKept(page, `.aic-${form}`);
  });
}

test('panel: one open from the start beside the page leaves the focus on the page', async ({ page }) => {
  await page.setViewportSize(COMPUTER);
  await openSite(page, '<aiconnect-chat variant="panel" open></aiconnect-chat>');
  await expect(page.locator('.aic-panel')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Before' })).toBeFocused();
});

// The names of the buttons the browser gives a screen reader.
async function readableButtons(page: Page) {
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send('Accessibility.getFullAXTree');
  await session.detach();
  return nodes.filter((node) => !node.ignored && node.role?.value === 'button').map((node) => node.name?.value);
}

const inertOnes = (page: Page) => page.evaluate(() => [...document.querySelectorAll('[inert]')].map(({ id }) => id));

for (const { form, button, layer } of [...FORMS, { form: 'page', button: '.aic-launcher', layer: '.aic-page' }]) {
  test(`${form}: a screen reader reads the chat alone on a phone, and the page again once it closes`, async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await openSite(page, `<main><aiconnect-chat variant="${form}"></aiconnect-chat><button>Beside</button></main>`
      + '<button inert>Off</button>');
    await page.locator(button).click();
    await expect(page.locator(layer)).toBeVisible();
    await expect.poll(() => readableButtons(page)).not.toContain('Before');
    const open = await readableButtons(page);
    expect(open).toContain('Close');
    expect(open).not.toContain('After');
    expect(open).not.toContain('Beside');

    await page.keyboard.press('Escape');
    await expect(page.locator(button)).toBeFocused();
    const closed = await readableButtons(page);
    expect(closed).toEqual(expect.arrayContaining(['Before', 'Beside', 'After']));
    // The site's own inert stays.
    expect(closed).not.toContain('Off');
  });
}

test('what the site adds behind the chat is out of reach, and what it opens over the chat is not', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openSite(page, '<aiconnect-chat variant="panel"></aiconnect-chat>'
    + '<div id="site"><button>Shop</button><div id="toast" popover="manual"><button>Undo</button></div>'
    + '<dialog id="ask"><button>Confirm</button></dialog></div>');
  await page.locator('.aic-launcher').click();
  await expect.poll(() => readableButtons(page)).not.toContain('Shop');

  await page.evaluate(() => {
    const next = document.createElement('button');
    next.textContent = 'Next page';
    document.body.append(next);
  });
  expect(await readableButtons(page)).not.toContain('Next page');

  await page.evaluate(() => document.querySelector<HTMLElement>('#toast')?.showPopover());
  await expect.poll(() => readableButtons(page)).toContain('Undo');
  expect(await readableButtons(page)).not.toContain('Shop');
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.evaluate(() => document.querySelector<HTMLElement>('#toast')?.hidePopover());
  await expect.poll(() => inertOnes(page)).toContain('site');

  await page.evaluate(() => document.querySelector<HTMLDialogElement>('#ask')?.showModal());
  // Pressed with the mouse itself: Playwright's click() refuses any element under an `inert` one, which the browser's
  // modal dialog escapes.
  const ask = page.getByRole('button', { name: 'Confirm' });
  await ask.evaluate((node) => node.addEventListener('click', () => {
    node.textContent = 'Confirmed';
  }));
  const box = await ask.boundingBox();
  await page.mouse.click((box?.x ?? 0) + 5, (box?.y ?? 0) + 5);
  await expect.poll(() => readableButtons(page)).toContain('Confirmed');
});

test('a chat opened over another is usable, and the page comes back once both are closed', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openSite(page, '<aiconnect-chat id="first" variant="panel"></aiconnect-chat>'
    + '<aiconnect-chat id="second" variant="page"></aiconnect-chat>');
  const setOpen = (id: string, open: boolean) => page.locator(id).evaluate(
    (chat, value) => chat.toggleAttribute('open', value), open);
  await page.locator('#first .aic-launcher').click();
  await expect.poll(() => inertOnes(page)).toContain('second');
  await setOpen('#second', true);
  await expect.poll(() => inertOnes(page)).toContain('first');
  expect(await inertOnes(page)).not.toContain('second');
  await page.locator('#second .aic-field-input').fill('Hello');

  await setOpen('#second', false);
  await expect.poll(() => inertOnes(page)).toContain('second');
  expect(await inertOnes(page)).not.toContain('first');
  await page.keyboard.press('Escape');
  await expect(page.locator('#first .aic-panel')).toBeHidden();
  await expect.poll(() => inertOnes(page)).toEqual([]);
});
