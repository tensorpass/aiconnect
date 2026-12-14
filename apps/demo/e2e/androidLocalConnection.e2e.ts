// Chrome on Android without the wallet, end to end: Use TensorPass hands the tab's session to the TensorPass
// app through an intent address, the app (played in Node, playedTensorPassApp.ts) listens on the loopback,
// and once the tab is visible again the page connects, checks the app's hello and asks its question over
// sealed frames; the answer streams into the module, and a reload connects again on the same session. Another
// app holding the first port, which greets every page, is passed over for the app on the next port. The app of
// protocol 1, the TensorPass app 0.2.2 on Google Play, still answers the page until the first release after
// 28 December 2026, for the transition to protocol 2 decided on 14 December 2026. After
// Block on Chrome's prompt to access apps on the device, played through the Permissions API, the step tells the
// visitor how to allow the site and offers Use TensorPass again once they do.
// Chrome on Android is emulated in Chromium from Playwright's device list.

import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { handOverOf, PlayedSquatter, PlayedTensorPassApp } from './playedTensorPassApp.ts';
import type { PlayedProtocol, PlayedRequest } from './playedTensorPassApp.ts';

const PIXEL = devices['Pixel 7'];
const ORIGIN = 'http://localhost:4615';
const PAGE = `${ORIGIN}/?module=inline`;
const FIRST_PORT = 47760;
const LINK = { connected: true, providerName: 'Claude', model: 'claude-sonnet-4-5' };

test.use({
  userAgent: PIXEL.userAgent,
  viewport: PIXEL.viewport,
  deviceScaleFactor: PIXEL.deviceScaleFactor,
  isMobile: PIXEL.isMobile,
  hasTouch: PIXEL.hasTouch,
});

// The address the page opens: Chromium on a computer has no app for an intent address and stays on the page,
// so the test reads the navigation the page asked for from the DevTools protocol.
async function handOverAddress(page: Page, click: () => Promise<void>): Promise<string> {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Page.enable');
  const requested = new Promise<string>((resolve) => {
    devtools.on('Page.frameRequestedNavigation', ({ url }) => {
      if (url.startsWith('intent:')) {
        resolve(url);
      }
    });
  });
  await click();
  return requested;
}

// The app answers a link to the site, and a chat that streams who answers and its text, holding its second
// half until the test has seen the first.
function playOf(halfway: Promise<void>) {
  return async function* play(request: PlayedRequest): AsyncGenerator<object> {
    if (request.method !== 'chat') {
      yield { kind: 'result', result: LINK };
      return;
    }
    yield { kind: 'start', providerName: LINK.providerName, model: LINK.model };
    yield { kind: 'text', delta: 'Try ' };
    await halfway;
    yield { kind: 'text', delta: 'Piranesi.' };
    yield {
      kind: 'result',
      result: { message: { role: 'assistant', content: 'Try Piranesi.' }, finishReason: 'stop', model: LINK.model },
    };
  };
}

test('the connect window offers Use TensorPass as a button, with no link', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect your AI' }).click();
  const dialog = page.getByRole('dialog', { name: 'Connect your AI' });
  await expect(dialog.getByText('Use your AI on this phone')).toBeVisible();
  await expect(dialog.getByText('This site answers through the TensorPass app on this phone, with your AI accounts.'))
    .toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Use TensorPass' })).toBeVisible();
  await expect(dialog.getByRole('link')).toHaveCount(0);
});

// Chrome's answer to its prompt, as `navigator.permissions.query({ name: 'loopback-network' })` gives it; the
// test changes it with `window.playedLoopback.change(state)`, as the visitor does in the site's settings.
async function playLoopbackAccess(page: Page, state: string): Promise<void> {
  await page.addInitScript((initial) => {
    const status = Object.assign(new EventTarget(), { state: initial });
    const change = (next: string) => {
      status.state = next;
      status.dispatchEvent(new Event('change'));
    };
    Object.assign(window, { playedLoopback: { change } });
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = (descriptor) => (descriptor.name as string) === 'loopback-network'
      ? Promise.resolve(status as unknown as PermissionStatus) : query(descriptor);
  }, state);
}

test('after Block the module tells how to allow the site, and offers Use TensorPass once it is allowed',
  async ({ page }) => {
    await playLoopbackAccess(page, 'denied');
    await page.goto(PAGE);
    await expect(page.getByText('Allow this site to reach the TensorPass app')).toBeVisible();
    await expect(page.getByText('Site controls, then Permissions, and allow Apps on device', { exact: false }))
      .toBeVisible();
    await expect(page.getByRole('button', { name: 'Use TensorPass' })).toHaveCount(0);
    await page.evaluate(() => (window as unknown as { playedLoopback: { change: (state: string) => void } })
      .playedLoopback.change('granted'));
    await expect(page.getByRole('button', { name: 'Use TensorPass' })).toBeVisible();
    await expect(page.getByText('Allow this site to reach the TensorPass app')).toHaveCount(0);
  });

test('before Chrome asked, the connect window says to tap Allow under Use TensorPass', async ({ page }) => {
  await playLoopbackAccess(page, 'prompt');
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect your AI' }).click();
  const dialog = page.getByRole('dialog', { name: 'Connect your AI' });
  await expect(dialog.getByRole('button', { name: 'Use TensorPass' })).toBeVisible();
  await expect(dialog.getByText('When the browser asks to let this site access other apps and services on this '
    + 'device, tap Allow.')).toBeVisible();
});

// The app of the hand over Use TensorPass makes on the page, speaking `protocol`, with the function that lets
// the chat's second half stream.
async function handOverToPlayedApp(page: Page, protocol: PlayedProtocol) {
  await page.goto(PAGE);
  const address = await handOverAddress(page, () => page.getByRole('button', { name: 'Use TensorPass' }).click());
  const handOver = handOverOf(address);
  expect(handOver.url).toBe(PAGE);
  expect(Buffer.from(handOver.session, 'base64url')).toHaveLength(16);
  expect(Buffer.from(handOver.key, 'base64url')).toHaveLength(65);
  let release = () => undefined as void;
  const app = new PlayedTensorPassApp(handOver, playOf(new Promise((resolve) => {
    release = resolve;
  })), protocol);
  return { handOver, app, release: () => release() };
}

// The tab becomes visible again, the visitor asks, and the app's answer streams into the module.
async function askOverTheConnection(page: Page, release: () => void): Promise<void> {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.getByRole('textbox', { name: 'Ask a question' }).fill('A book about the sea');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.aic-answer')).toContainText('Try');
  release();
  await expect(page.locator('.aic-answer')).toHaveText('Try Piranesi.');
  // Chrome is not the app's own browser: the wallet says host 'local' and the module keeps its credit.
  await expect(page.locator('.aic-module-foot').getByRole('link', { name: 'AI features powered by TensorPass' }))
    .toBeVisible();
}

test('Use TensorPass hands over to the app, and the answer streams over the local connection', async ({ page }) => {
  const { handOver, app, release } = await handOverToPlayedApp(page, 2);
  const squatter = new PlayedSquatter();
  await squatter.listen(FIRST_PORT);
  await app.listen(FIRST_PORT + 1);
  try {
    await askOverTheConnection(page, release);
    expect(app.origins).toEqual([ORIGIN]);
    expect(squatter.reached).toHaveLength(1);
    const squatted = new URL(squatter.reached[0], 'ws://127.0.0.1');
    expect(squatted.searchParams.get('session')).toBe(handOver.session);
    expect(Buffer.from(squatted.searchParams.get('challenge') ?? '', 'base64url')).toHaveLength(16);
    const methods = app.received.map((message) => (message as { request?: PlayedRequest }).request?.method);
    expect(methods).toEqual(expect.arrayContaining(['status', 'chat']));

    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Ask a question' })).toBeVisible();
    expect(app.origins).toEqual([ORIGIN, ORIGIN]);
  } finally {
    await Promise.all([app.close(), squatter.close()]);
  }
});

test('the app of protocol 1 still answers the page during the transition to protocol 2', async ({ page }) => {
  const { app, release } = await handOverToPlayedApp(page, 1);
  await app.listen(FIRST_PORT);
  try {
    await askOverTheConnection(page, release);
    const methods = app.received.map((message) => (message as { request?: PlayedRequest }).request?.method);
    expect(methods).toEqual(expect.arrayContaining(['status', 'chat']));
    expect(app.received).not.toContainEqual({ ready: true });
  } finally {
    await app.close();
  }
});
