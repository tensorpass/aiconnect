// The site's return page of a web sign in, the address a site passes as `signInCallback`. It does one
// thing on load: in the popup, it hands the provider's answer to the page that opened it and closes; in the
// tab of a sign in the browser kept out of a popup, it sends the tab back to the page the sign in started
// from, whose client finishes it. A popup the browser does not let close shows one line saying so. It
// imports nothing else of the SDK, so the page stays small.

import {
  openedBySite, pendingAnswer, redirectedSignIn, refusalIn, returnToOpener, samePage, windowMark, withAnswer,
} from './signInWindow.ts';

// The line a popup shows when the browser keeps it open, in the languages of the connect window.
const CLOSE_LINES: Record<string, string> = {
  en: 'You are signed in. You can close this window.',
  fr: 'Vous êtes connecté. Vous pouvez fermer cette fenêtre.',
  he: 'התחברתם. אפשר לסגור את החלון הזה.',
  ar: 'تم تسجيل دخولك. يمكنك إغلاق هذه النافذة.',
  zh: '你已登录。可以关闭此窗口。',
};

export type SignInReturn = 'window' | 'redirect' | 'none';

function closeLine(): string {
  const language = (globalThis.navigator?.language ?? 'en').slice(0, 2);
  return CLOSE_LINES[language] ?? CLOSE_LINES.en;
}

// A return page that loads its script in <head> without `defer` runs it before the body exists, so the line
// waits for the body.
function showCloseLine(): void {
  if (!document.body) {
    document.addEventListener('DOMContentLoaded', showCloseLine, { once: true });
    return;
  }
  const line = document.createElement('p');
  line.textContent = closeLine();
  line.style.cssText = 'margin:40px auto;max-width:28em;padding:0 16px;font:16px/1.5 system-ui,sans-serif;'
    + 'text-align:center';
  document.body.replaceChildren(line);
}

// Runs on the return page's load and answers what the page was: a popup's return, a tab's return, or a
// visit with no sign in waiting, which leaves the page as it is. OpenRouter's refusal comes back bare (`refusalIn`),
// which the page reads only in the popup the site opened, or in the tab that left for the sign in when it came back
// to the return page it gave, so a visit of the page in another tab reads nothing (#54). A refusal shows no line.
export function finishSignIn(): SignInReturn {
  const mark = windowMark();
  const answer = pendingAnswer(location.href, mark);
  const refusal = answer || !openedBySite() ? null : refusalIn(location.href, mark);
  if (answer ?? refusal) {
    returnToOpener((answer ?? refusal)!);
    if (answer && !window.closed) {
      showCloseLine();
    }
    return 'window';
  }
  const pending = redirectedSignIn();
  const returned = pendingAnswer(location.href, pending)
    ?? (pending && samePage(location.href, pending.redirectUri) ? refusalIn(location.href, pending) : null);
  if (!pending || !returned) {
    return 'none';
  }
  location.replace(withAnswer(pending.returnTo, returned));
  return 'redirect';
}
