// The warning a page writes to its console when the browser does not count it as a secure context, as a page served
// over plain http from any host but localhost. The browser gives such a page no `crypto.subtle`, so the free answers
// are not offered and a sign in fails before its window opens an address, and AI Wallet is not found there even when
// it is installed (#983). The visitor sees the same install button as on any page without the wallet, so the
// developer learns the cause from this warning.
// A page writes it once a page load, however many clients it builds.

const INSECURE_PAGE = 'AI Connect: this page is not a secure context (window.isSecureContext is false), as a '
  + 'page served over http from another host than localhost. On such a page the free answers are not offered, Sign in '
  + 'with TensorPass and Sign in with OpenRouter fail, and AI Wallet is not found even when it is installed. Serve the '
  + 'page over https, or from http://localhost while you test it.';

let warned = false;

// Only `false` counts: a browser or a test page that does not say gets no warning.
export function warnInsecurePage(secure: boolean | undefined): void {
  if (warned || secure !== false) {
    return;
  }
  warned = true;
  console.warn(INSECURE_PAGE);
}
