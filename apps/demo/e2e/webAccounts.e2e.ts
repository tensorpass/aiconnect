// A visitor without AI Wallet signs in on the page: OpenRouter, offered to every site, and the TensorPass plan,
// offered with a site key. OpenRouter and TensorPass's gateway are played by the test: each sign in page sends
// the popup straight back to the site with a code, the code becomes a credential, and the chat streams a tool
// call and then an answer built from the demo's catalog. Once a sign in closes the connect window, the focus goes
// to the control that took the connect button's place.

import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Locator, Page, Route } from '@playwright/test';
import { CORS, GATEWAY, SITE_KEY } from './playedGateway.ts';

const LOADER = createRequire(import.meta.url).resolve('@tensorpass/aiconnect-elements/aiconnect-loader.js');

const ISOLATING_PAGE = 'https://accounts.isolating.test/signin';
// A developer's Solana payout address, which the demo passes to the client as `devId` from its address.
const DEV_ID = 'CkGjwUJL7S9F2FYyvFnh1ShgznwmoafdqD2BXZMzNnca';

interface Played {
  // The sign in addresses the popup opened, and the chat calls with their headers and bodies.
  signIns: URL[];
  chats: { authorization: string | null; devId: string | null; body: Record<string, unknown> }[];
}

const stream = (events: unknown[]) => events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')
  + 'data: [DONE]\n\n';

const TOOL_CALL = [{ choices: [{ delta: { tool_calls: [{
  index: 0, id: 'call_1', function: { name: 'search_books', arguments: '{"mood":"calm"}' },
}] }, finish_reason: 'tool_calls' }] }];
const ANSWER = [
  { model: 'played/model', choices: [{ delta: { content: 'Try Piranesi, ' } }] },
  { choices: [{ delta: { content: 'a calm and strange book.' }, finish_reason: 'stop' }] },
];

// A sign in page that sends the window back to the address the site gave, as the provider does once the
// visitor approves, or declines.
function signInPage(back: string): string {
  return `<!doctype html><title>Sign in</title><script>location.replace(${JSON.stringify(back)});</script>`;
}

async function answerChat(route: Route, played: Played) {
  if (route.request().method() === 'OPTIONS') {
    await route.fulfill({ status: 204, headers: CORS });
    return;
  }
  const request = route.request();
  const body = request.postDataJSON() as Record<string, unknown>;
  const headers = request.headers();
  const devId = headers['x-tensorpass-dev-id'] ?? null;
  played.chats.push({ authorization: headers.authorization ?? null, devId, body });
  const events = played.chats.length % 2 === 1 ? TOOL_CALL : ANSWER;
  await route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'text/event-stream' }, body: stream(events) });
}

// OpenRouter as it answered live on 16 November 2026: back to the callback address with the code alone,
// any query of the address dropped. With `isolate`, its page first passes through a page of another origin
// that sets a Cross-Origin-Opener-Policy, as a sign in with Google does, which cuts the popup from its opener.
async function playOpenRouter(context: BrowserContext, played: Played, isolate = false) {
  await context.route('https://openrouter.ai/auth**', async (route) => {
    const url = new URL(route.request().url());
    played.signIns.push(url);
    const back = new URL(url.searchParams.get('callback_url')!);
    back.search = '?code=c1';
    const next = isolate ? `${ISOLATING_PAGE}?back=${encodeURIComponent(back.toString())}` : back.toString();
    await route.fulfill({ contentType: 'text/html', body: signInPage(next) });
  });
  await context.route(`${ISOLATING_PAGE}**`, (route) => route.fulfill({
    contentType: 'text/html',
    headers: { 'cross-origin-opener-policy': 'same-origin' },
    body: signInPage(new URL(route.request().url()).searchParams.get('back')!),
  }));
  await context.route('https://openrouter.ai/api/v1/auth/keys', (route) => (route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ headers: CORS, json: { key: 'sk-or-v1-played' } })));
  await context.route('https://openrouter.ai/api/v1/chat/completions', (route) => answerChat(route, played));
  await context.route('https://openrouter.ai/api/v1/models/**', (route) => route.fulfill({
    headers: CORS, json: { data: { id: 'openrouter/auto', architecture: { input_modalities: ['text', 'image'] } } },
  }));
}

async function playGateway(context: BrowserContext, played: Played, outcome: 'approve' | 'decline') {
  await context.route(`${GATEWAY}/signin**`, async (route) => {
    const url = new URL(route.request().url());
    played.signIns.push(url);
    const back = new URL(url.searchParams.get('redirect_uri')!);
    back.searchParams.set('state', url.searchParams.get('state')!);
    if (outcome === 'approve') {
      back.searchParams.set('code', 'c2');
    } else {
      back.searchParams.set('error', 'access_denied');
    }
    await route.fulfill({ contentType: 'text/html', body: signInPage(back.toString()) });
  });
  const tokens = {
    access_token: 'tpp-played', token_type: 'Bearer', expires_in: 900, refresh_token: 'tpr-1', scope: 'chat',
  };
  await context.route(`${GATEWAY}/oauth/**`, (route) => route.fulfill({ headers: CORS, json: tokens }));
  await context.route(`${GATEWAY}/v1/chat/completions`, (route) => answerChat(route, played));
}

// Opens the connect window, checks the sign ins it offers in their order, and signs in to the account.
async function signIn(page: Page, account: string, offered: string[]) {
  await page.getByRole('button', { name: 'Connect your AI' }).click();
  const dialog = page.getByRole('dialog', { name: 'Connect your AI' });
  // The AIs that sign in on the page carry no tag.
  const direct = dialog.locator('.aic-choice:not(:has(.aic-choice-tag))');
  await expect(direct).toHaveText(offered.map((name) => new RegExp(`^Continue with ${name}`)));
  const popup = page.waitForEvent('popup');
  await dialog.getByRole('button', { name: `Continue with ${account}` }).click();
  return { dialog, popup: await popup };
}

async function askForABook(page: Page) {
  await page.getByPlaceholder('A calm book for tonight').fill('A calm book for tonight');
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(page.locator('.tool')).toContainText('search_books({"mood":"calm"})');
  await expect(page.locator('.answer')).toHaveText('Try Piranesi, a calm and strange book.');
}

test('OpenRouter signs in through its popup, answers with a tool call, and signs out', async ({ page, context }) => {
  const played: Played = { signIns: [], chats: [] };
  await playOpenRouter(context, played);
  await page.goto('/');
  const { popup } = await signIn(page, 'OpenRouter', ['OpenRouter']);
  await popup.waitForEvent('close');
  await expect(page.getByText('Connected with OpenRouter (openrouter/auto)')).toBeVisible();

  const authorize = played.signIns[0];
  expect(authorize.searchParams.get('code_challenge_method')).toBe('S256');
  expect(authorize.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(authorize.searchParams.get('callback_url')).toBe('http://localhost:4615/callback.html');
  expect(authorize.searchParams.get('state')).toMatch(/^[A-Za-z0-9_-]{22}$/);
  expect(authorize.searchParams.get('key_label')).toBe('localhost:4615');
  expect(authorize.searchParams.get('expiration')).toBe('30-days');

  await askForABook(page);
  expect(played.chats[0].authorization).toBe('Bearer sk-or-v1-played');
  expect(played.chats[0].body.model).toBe('openrouter/auto');
  expect(JSON.stringify(played.chats[1].body.messages)).toContain('Piranesi');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Connect your AI' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('aiconnect:web-account'))).toBeNull();

  // OpenRouter's key keeps working after the sign out, so the connect window links to its page.
  await page.getByRole('button', { name: 'Connect your AI' }).click();
  await expect(page.getByText('You signed out of this site. Your OpenRouter key works until you delete it.'))
    .toBeVisible();
  const keyHash = createHash('sha256').update('sk-or-v1-played').digest('hex');
  await expect(page.getByRole('link', { name: 'Delete the key on OpenRouter' }))
    .toHaveAttribute('href', `https://openrouter.ai/keys/${keyHash}`);
});

test('with a site key, the TensorPass plan comes first and answers through the gateway', async ({ page, context }) => {
  const played: Played = { signIns: [], chats: [] };
  await playGateway(context, played, 'approve');
  await page.goto(`/?siteKey=${SITE_KEY}&devId=${DEV_ID}`);
  const { popup } = await signIn(page, 'TensorPass', ['TensorPass', 'OpenRouter']);
  await popup.waitForEvent('close');
  await expect(page.getByText('Connected with TensorPass (quick)')).toBeVisible();
  expect(played.signIns[0].searchParams.get('client_id')).toBe(SITE_KEY);
  expect(played.signIns[0].searchParams.get('dev_id')).toBe(DEV_ID);

  await askForABook(page);
  expect(played.chats[0].authorization).toBe('Bearer tpp-played');
  expect(played.chats[0].body.model).toBe('quick');
  expect(played.chats.map((chat) => chat.devId)).toEqual([DEV_ID, DEV_ID]);
});

test('a TensorPass sign in the visitor declines says so in the connect window', async ({ page, context }) => {
  await playGateway(context, { signIns: [], chats: [] }, 'decline');
  await page.goto(`/?siteKey=${SITE_KEY}`);
  const { dialog, popup } = await signIn(page, 'TensorPass', ['TensorPass', 'OpenRouter']);
  await popup.waitForEvent('close');
  await expect(dialog.getByRole('alert')).toHaveText('You cancelled the sign in to TensorPass.');
  await expect(dialog.getByRole('button', { name: 'Continue with OpenRouter' })).toBeVisible();
});

// OpenRouter's Deny as #1956 recorded it on 28 December 2026: the window comes back to the callback address with no
// parameter at all, since OpenRouter returns no state and no error for a refusal. No real Deny was pressed here.
test('an OpenRouter sign in the visitor denies closes its window and says so in the connect window', async ({
  page, context,
}) => {
  await context.route('https://openrouter.ai/auth**', async (route) => {
    const back = new URL(new URL(route.request().url()).searchParams.get('callback_url')!);
    back.search = '';
    await route.fulfill({ contentType: 'text/html', body: signInPage(back.toString()) });
  });
  await page.goto('/');
  const { dialog, popup } = await signIn(page, 'OpenRouter', ['OpenRouter']);
  await expect.poll(() => popup.isClosed(), { message: 'the sign in window closes' }).toBe(true);
  await expect(dialog.getByRole('alert')).toHaveText('You cancelled the sign in to OpenRouter.');
  await expect(dialog.getByRole('button', { name: 'Continue with OpenRouter' })).toBeVisible();
});

// OpenRouter's Deny as above, played for a page that sets no `sign-in-callback`: the window comes back to that page.
async function denyOnOpenRouter(context: BrowserContext) {
  await context.route('https://openrouter.ai/auth**', async (route) => {
    const back = new URL(new URL(route.request().url()).searchParams.get('callback_url')!);
    back.search = '';
    await route.fulfill({ contentType: 'text/html', body: signInPage(back.toString()) });
  });
}

// Signs in to OpenRouter from the module `chat`, whose page the visitor denies, and checks the window closes and the
// module says so.
async function deniedIn(page: Page, chat: Locator) {
  const opened = page.waitForEvent('popup');
  await chat.getByRole('button', { name: 'Continue with OpenRouter' }).click();
  const popup = await opened;
  await expect.poll(() => popup.isClosed(), { message: 'the sign in window closes' }).toBe(true);
  await expect(chat.getByRole('alert')).toHaveText('You cancelled the sign in to OpenRouter.');
  await expect(chat.getByRole('button', { name: 'Continue with OpenRouter' })).toBeVisible();
}

// The Web Components page sets no `sign-in-callback`, so OpenRouter sends the window back to the page itself, whose own
// client reads the bare return.
test('an OpenRouter sign in the visitor denies on a page with no return page closes its window', async ({
  page, context,
}) => {
  await denyOnOpenRouter(context);
  await page.goto('/elements.html');
  await deniedIn(page, page.locator('aiconnect-chat[variant="inline"]'));
});

// A page with the loader and a panel alone, as a shop's app embed: the window comes back to a page whose loader draws
// the panel's button and loads the Web Components script only once it reads the sign in's return.
test('an OpenRouter sign in the visitor denies on a page with the loader and no return page closes its window',
  async ({ page, context }) => {
    await denyOnOpenRouter(context);
    await context.route('/shop.html', (route) => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><script src="/aiconnect-loader.js" defer></script><h1>Shop</h1>
        <aiconnect-chat variant="panel" data-elements-src="/aiconnect-elements.js"></aiconnect-chat>`,
    }));
    await context.route('/aiconnect-loader.js', (route) => route.fulfill({
      path: LOADER, contentType: 'text/javascript',
    }));
    await page.goto('/shop.html');
    await page.locator('.aic-launcher').first().click();
    const chat = page.locator('aiconnect-chat');
    await expect(chat.locator('.aic-panel')).toBeVisible();
    await deniedIn(page, chat);
  });

// The visitor clicks the page behind OpenRouter's sign in window, which stays on its page meanwhile (#1875).
test('the waiting step starts the sign in again in a new window for a visitor who lost the first one', async ({
  page, context,
}) => {
  const played: Played = { signIns: [], chats: [] };
  await context.route('https://openrouter.ai/auth**', (route) => {
    played.signIns.push(new URL(route.request().url()));
    return route.fulfill({
      contentType: 'text/html', body: '<!doctype html><title>OpenRouter</title><p>Sign in to OpenRouter</p>',
    });
  });
  await page.goto('/');
  const { dialog, popup } = await signIn(page, 'OpenRouter', ['OpenRouter']);
  await expect.poll(() => played.signIns.length).toBe(1);
  await page.bringToFront();
  const step = dialog.locator('.aic-web-step');
  await expect(step.getByRole('button')).toHaveText(['Continue with OpenRouter', 'Cancel']);
  await step.getByRole('button', { name: 'Continue with OpenRouter' }).click();
  await expect.poll(() => played.signIns.length).toBe(2);
  await expect(step).toContainText('Continue in the OpenRouter window');
  // The new sign in carries a state of its own, and the window of the first one is closed or now shows the second.
  expect(played.signIns[1].searchParams.get('state')).not.toBe(played.signIns[0].searchParams.get('state'));
  await step.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(() => context.pages().filter((open) => open !== page && !open.isClosed()).length).toBe(0);
  expect(popup.isClosed()).toBe(true);
});

test('a module offers the same accounts, in the page\'s language', async ({ page }) => {
  await page.goto(`/?module=inline&lang=fr&siteKey=${SITE_KEY}`);
  await expect(page.getByRole('button', { name: 'Continuer avec TensorPass' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuer avec OpenRouter' })).toBeVisible();
});

test('a popup a provider page cut from its opener still hands the sign in back and closes', async ({
  page, context,
}) => {
  const played: Played = { signIns: [], chats: [] };
  await playOpenRouter(context, played, true);
  await page.goto('/');
  const { popup } = await signIn(page, 'OpenRouter', ['OpenRouter']);
  await popup.waitForEvent('close');
  await expect(page.getByText('Connected with OpenRouter (openrouter/auto)')).toBeVisible();
});

// The connection removes the connect button that opened the window, and the demo puts its connection line in
// that place, so the focus goes to the line's Sign out button.
test('once a sign in connects the site, the focus goes to the control that took the connect button\'s place', async ({
  page, context,
}) => {
  await playOpenRouter(context, { signIns: [], chats: [] });
  await page.goto('/');
  const { dialog, popup } = await signIn(page, 'OpenRouter', ['OpenRouter']);
  await popup.waitForEvent('close');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeFocused();
});

// An editor's preview, as StackBlitz shows the bookshop example: the site stands in a frame of another origin, whose
// page isolates itself with a Cross-Origin-Opener-Policy. `window.open` then answers null and opens an empty window all
// the same, and OpenRouter's page opens in no frame.
test('a sign in from a page in an isolated editor\'s frame keeps the page and says to open it in its own tab', async ({
  page, context, baseURL,
}) => {
  await context.route('https://openrouter.ai/**', (route) => route.fulfill({
    contentType: 'text/html', headers: { 'x-frame-options': 'SAMEORIGIN' }, body: 'Sign in',
  }));
  const editor = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html', 'cross-origin-opener-policy': 'same-origin' });
    response.end(`<iframe src="${baseURL}/?module=inline" width="900" height="700"></iframe>`);
  });
  await new Promise<void>((resolve) => { editor.listen(0, '127.0.0.1', resolve); });
  editor.unref();
  await page.goto(`http://127.0.0.1:${(editor.address() as AddressInfo).port}/`);
  const preview = page.frameLocator('iframe');
  await preview.getByRole('button', { name: 'Continue with OpenRouter' }).click();
  await expect(preview.getByRole('alert')).toHaveText('You cannot sign in to OpenRouter while this page is shown '
    + 'inside another one. Open this page in its own tab, then sign in.');
  await expect(preview.getByRole('textbox', { name: 'Ask a question' })).toBeVisible();
});
