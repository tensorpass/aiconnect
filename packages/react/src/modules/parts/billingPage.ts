// The tab the plan offer sends to TensorPass's billing page, opened during the visitor's click.

import { androidBrowserOf, iosBrowserOf, type PlanAccess } from '@tensorpass/aiconnect';

// Opened empty during the click, so the browser lets it open; null where the browser blocks it. Android's
// WebView opens no window unless its app supports several (`WebSettings.setSupportMultipleWindows`, off by
// default): `window.open` returns the page's own window there and starts taking the page to
// `about:blank#blocked`. `stop` cancels that navigation, and the page itself goes to the billing page, as it
// does where the tab is blocked, as `openSignInWindow` in the core package does for a sign in.
// An app that turns several windows on, as Flutter's webview_flutter does for every WebView it creates,
// answers `window.open` with a window of its own that the app may never show, or may drop before TensorPass
// gives the billing address, and the checkout then does nothing. On an iPhone or an iPad, webview_flutter and
// react-native-webview load the tab's empty address in the page's own view by default and answer null, so the
// shop is gone before the billing page comes (#1665). So a web view of either system opens no tab, and the page
// itself goes to the billing page, as `openSignInWindow` reads the same two checks.
function openTab(): Window | null {
  const { userAgent, platform, maxTouchPoints } = navigator;
  if (androidBrowserOf(userAgent, platform) === 'webview'
    || iosBrowserOf(userAgent, maxTouchPoints, 'brave' in navigator)?.webView) {
    return null;
  }
  const opened = window.open('', '_blank');
  if (opened !== window) {
    return opened;
  }
  window.stop();
  return null;
}

// Sends the tab to the billing page once TensorPass gives its address. The tab gets no handle on the site's
// page. A failed read closes the tab it opened, never the site's own page.
export function openBillingPage(access: PlanAccess, plan: string): Promise<void> {
  const tab = openTab();
  if (tab) {
    tab.opener = null;
  }
  return access.billingPage(plan).then((url) => {
    if (tab) {
      tab.location.href = url;
    } else {
      location.assign(url);
    }
  }, (error: unknown) => {
    tab?.close();
    throw error;
  });
}
