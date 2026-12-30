// The sign in of a visitor inside an app's web view, which keeps no popup beside the page: the page itself goes to
// the provider and finishes the sign in on its return.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { installBrowser, mapStorage, ORIGIN, removeBrowser, source, until } from './signInBrowser.testing.ts';
import { WebAccountStore } from './webAccountStore.ts';

afterEach(removeBrowser);

// Android's WebView opens no window unless its app supports several, which is off by default
// (WebSettings.setSupportMultipleWindows): `window.open` returns the page's own window there, and the WebView
// starts taking the page to about:blank#blocked.
test('a web view that answers window.open with the page\'s own window signs in through the page itself', async () => {
  const browser = installBrowser({ href: `${ORIGIN}/books` });
  let stopped = 0;
  Object.assign(window, { location, open: () => window, stop: () => (stopped += 1) });
  const store = new WebAccountStore(mapStorage());
  await source(store).web.signIn('openrouter');
  // The page leaves for the provider's sign in.
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(browser.assigned.length, 1, 'the page keeps its sign in and goes to the provider itself');
  assert.equal(stopped, 1, 'the navigation the web view began is cancelled');
  const authorize = new URL(browser.assigned[0]);
  assert.equal(authorize.origin, 'https://openrouter.ai');

  location.href = `${authorize.searchParams.get('callback_url')}?code=code-7`;
  const returned = source(store);
  assert.equal(returned.web.takeCallback(), 'redirect');
  assert.equal(location.href, `${ORIGIN}/books`);
  await until(returned.changes, 'connected');
  assert.deepEqual(store.read(), { account: 'openrouter', key: 'sk-or-1' });
});

// Flutter's webview_flutter turns multiple windows on for every WebView it creates, and its onCreateWindow loads
// the new window's first address in the page's own WebView. `window.open` answers a new window there, not the
// page's own, and the sign in that the popup would hold replaces the page instead.
const FLUTTER_WEBVIEW = 'Mozilla/5.0 (Linux; Android 12; DE2118 Build/SKQ1.210216.001; wv) AppleWebKit/537.36 '
  + '(KHTML, like Gecko) Version/4.0 Chrome/159.0.8154.107 Mobile Safari/537.36';

test('an Android web view that opens windows in the page itself signs in through the page itself', async () => {
  const browser = installBrowser({ href: `${ORIGIN}/books` });
  const navigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: FLUTTER_WEBVIEW }, configurable: true });
  try {
    const store = new WebAccountStore(mapStorage());
    await source(store).web.signIn('openrouter');
    // The sign in's address replaces the page in the web view, which hides it.
    window.dispatchEvent(new Event('pagehide'));
    assert.equal(browser.popups.length, 0, 'no window is opened for the sign in');
    assert.equal(browser.assigned.length, 1, 'the page keeps its sign in and goes to the provider itself');
    const authorize = new URL(browser.assigned[0]);
    assert.equal(authorize.origin, 'https://openrouter.ai');

    location.href = `${authorize.searchParams.get('callback_url')}?code=code-7`;
    const returned = source(store);
    assert.equal(returned.web.takeCallback(), 'redirect');
    await until(returned.changes, 'connected');
    assert.deepEqual(store.read(), { account: 'openrouter', key: 'sk-or-1' });
  } finally {
    Object.defineProperty(globalThis, 'navigator', navigator!);
  }
});

// webview_flutter and react-native-webview by default answer a new window on an iPhone by loading its address in the
// page's own WKWebView, so `window.open` itself takes the page away.
test('a web view of an iPhone or iPad app opens no window to sign in, where a browser keeps its popup', async () => {
  const webKit = (device: string) => `Mozilla/5.0 (${device}) AppleWebKit/605.1.15 (KHTML, like Gecko)`;
  const iphone = webKit('iPhone; CPU iPhone OS 18_7 like Mac OS X');
  const ipad = webKit('Macintosh; Intel Mac OS X 10_15_7');
  const cases = [
    { userAgent: `${iphone} Mobile/15E148`, popups: 0 },
    { userAgent: `${iphone} Mobile/24A437 Instagram 459.0.0.32.64 (iPhone13,3; iOS 27_0) Safari/604.1`, popups: 0 },
    { userAgent: ipad, maxTouchPoints: 5, popups: 0 },
    { userAgent: ipad, maxTouchPoints: 0, popups: 1 },
    { userAgent: `${iphone} Version/26.0 Mobile/15E148 Safari/604.1`, popups: 1 },
    { userAgent: `${iphone} CriOS/150.0.7871.51 Mobile/15E148 Safari/604.1`, popups: 1 },
    { userAgent: `${iphone} Mobile/15E148`, brave: {}, popups: 1 },
  ];
  const navigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    for (const { popups, ...signals } of cases) {
      const browser = installBrowser({ href: `${ORIGIN}/books` });
      Object.defineProperty(globalThis, 'navigator', { value: signals, configurable: true });
      const { web } = source();
      await web.signIn('openrouter');
      web.cancel();
      assert.equal(browser.popups.length, popups, signals.userAgent);
      assert.equal(browser.assigned.length, 1 - popups, signals.userAgent);
    }
  } finally {
    Object.defineProperty(globalThis, 'navigator', navigator!);
  }
});
