// Two tabs of one site that sign in at the same time. Each has its window and its popup, and both write the window
// mark of their sign in in the localStorage they share, where the page a popup comes back to finds its sign in. A tab
// that starts a sign in, or leaves, keeps the other tab's mark.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { installBrowser, mapStorage, ORIGIN, removeBrowser, source, until } from './signInBrowser.testing.ts';
import { isSignInReturn } from './signInWindow.ts';
import type { WebAccountId } from './webAccountStore.ts';

let siteStorage = mapStorage();
const waiting: ReturnType<typeof source>['web'][] = [];

afterEach(() => {
  // A sign in left waiting keeps a timer and a channel, which would hold the test process open.
  waiting.splice(0).forEach((web) => web.cancel());
  removeBrowser();
  siteStorage = mapStorage();
});

// Loads an address of the site in a window of its own, with the localStorage every window of the site shares.
function openWindow(href: string) {
  const browser = installBrowser({ href });
  Object.assign(globalThis, { localStorage: siteStorage });
  return browser;
}

// A tab of the site whose visitor clicked a sign in, with the state its popup took to the provider.
async function signInFromNewTab(account: WebAccountId) {
  const { popups } = openWindow(`${ORIGIN}/books`);
  const tab = { ...source(), window: globalThis.window };
  waiting.push(tab.web);
  await tab.web.signIn(account);
  return { ...tab, state: new URL(popups[0].location.href).searchParams.get('state')! };
}

test('two tabs that sign in at the same time each get the answer of their own popup', async () => {
  const first = await signInFromNewTab('tensorpass');
  const second = await signInFromNewTab('openrouter');
  for (const { state, changes, store, account } of [
    { ...first, account: 'tensorpass' }, { ...second, account: 'openrouter' },
  ]) {
    openWindow(`${ORIGIN}/books?code=code-1&state=${state}`);
    assert.equal(isSignInReturn(location.href), true, `the loader loads the client in the ${account} popup`);
    assert.equal(source().web.takeCallback(), 'window', `the ${account} popup hands its answer back`);
    assert.equal(isSignInReturn(location.href), false, 'an answer is taken once');
    await until(changes, 'connected');
    assert.equal(store.read()?.account, account);
  }
});

test('a tab the visitor closes during its sign in keeps the sign in another tab started since', async () => {
  const closed = await signInFromNewTab('tensorpass');
  const kept = await signInFromNewTab('openrouter');
  closed.window.dispatchEvent(new Event('pagehide'));
  // OpenRouter's code may come back without its state, and goes to the latest sign in then.
  openWindow(`${ORIGIN}/books?code=code-2`);
  assert.equal(source().web.takeCallback(), 'window', 'the popup hands its answer back');
  await until(kept.changes, 'connected');
  assert.equal(kept.store.read()?.account, 'openrouter');
});
