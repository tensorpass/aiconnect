// The window a web sign in runs in, and the way its answer comes back to the page that opened it.
//
// The page opens a popup from the visitor's click, and the provider's sign in sends it back to the site's
// return address (the `signInCallback` page, or else the page itself) with the code (or OAuth's error) and
// the sign in's state. The page there finds the state the opener marked in the origin's storage, hands the
// answer to the opener and closes. A
// sign in page that isolates itself from its opener with a Cross-Origin-Opener-Policy, as Google's and
// some providers' pages do, leaves the popup without `window.opener` once it comes back, so the answer
// also goes by a BroadcastChannel named after the state and by a storage event, which reach every page of
// the same origin and no other. Where the browser blocks the popup, the page itself goes to the sign in
// and comes back to finish it, its pending sign in kept in the tab's sessionStorage.

import { againForFirstSeconds } from '../againForFirstSeconds.ts';
import { androidBrowserOf, iosBrowserOf } from '../walletRoute.ts';
import { visitorSignals } from '../visitorBrowser.ts';
import type { WebAccountId } from './webAccountStore.ts';

const WINDOW_NAME = 'aiconnect-sign-in';
const WINDOW_FEATURES = 'popup,width=520,height=720';
const CHANNEL_PREFIX = 'aiconnect:sign-in:';
// The answer written for the storage event, removed at once.
const RESULT_KEY = 'aiconnect:sign-in-result';
const MESSAGE_TYPE = 'aiconnect:sign-in';
// The state of the sign in whose popup is open, in localStorage, which the popup shares with its opener.
const WINDOW_MARK = 'aiconnect:sign-in-window';
// The state of the sign in a popup was opened for, in the popup's own sessionStorage, which no other tab reads.
const POPUP_MARK = 'aiconnect:sign-in-popup';
// How long a sign in waits for its answer before it expires, ten minutes. esbuild leaves a plain number out of the
// loader, which never reads it, where it kept `10 * 60_000`.
export const SIGN_IN_WAIT_MS = 600_000;
// The sign in a page left for the provider's page in place of a popup, in sessionStorage.
const REDIRECT_KEY = 'aiconnect:sign-in';
// The parameters a callback adds to the page's address, removed once the sign in is read. `aiconnect_state`
// is the state an earlier release carried in the address.
const CALLBACK_PARAMS = ['aiconnect_state', 'code', 'state', 'error', 'error_description', 'error_uri', 'iss'];

export interface SignInResult {
  state: string;
  code?: string;
  error?: string;
}

export interface PendingSignIn {
  account: WebAccountId;
  state: string;
  verifier: string;
  redirectUri: string;
  // The page the sign in started from, which a dedicated return page sends the tab back to.
  returnTo: string;
}

// Storage access throws where the browser blocks it; the sign in then runs without the mark.
function attempt<T>(work: () => T): T | undefined {
  try {
    return work();
  } catch {
    return undefined;
  }
}

function withoutCallback(address: string): URL {
  const url = new URL(address);
  for (const name of CALLBACK_PARAMS) {
    url.searchParams.delete(name);
  }
  return url;
}

// The page's own address, without the parameters of a sign in's answer.
export function pageAddress(): string {
  const url = withoutCallback(location.href);
  url.hash = '';
  return url.toString();
}

// Where the provider sends the sign in back to: the site's return page, a path or an address on the page's
// own origin, or else the page itself.
export function callbackAddress(signInCallback?: string): string {
  if (!signInCallback) {
    return pageAddress();
  }
  const url = new URL(signInCallback, location.href);
  if (url.origin !== location.origin) {
    throw new Error(`signInCallback must be on this page's origin, ${location.origin}`);
  }
  return url.toString();
}

// The page a sign in started from, with the answer for its client to finish.
export function withAnswer(address: string, answer: SignInResult): string {
  const url = new URL(address);
  url.searchParams.set('state', answer.state);
  url.searchParams.set(answer.code ? 'code' : 'error', answer.code ?? answer.error ?? 'server_error');
  return url.toString();
}

// Opened empty during the click, so the browser lets it open; null where the browser blocks it. Android's
// WebView opens no window unless its app supports several (`WebSettings.setSupportMultipleWindows`, off by
// default): `window.open` returns the page's own window there and starts taking the page to
// `about:blank#blocked`. `stop` cancels that navigation, and the page itself goes to the sign in, as it does
// where the popup is blocked.
// An app that turns multiple windows on, as Flutter's webview_flutter does for every WebView it creates,
// answers `window.open` with a new window whose first address its `onCreateWindow` loads in the page's own
// WebView. The sign in then replaces the page, whose `pagehide` cancels it, and the code that comes back is
// dropped. On an iPhone, webview_flutter and react-native-webview by default load the new window's address in the
// page's own view too: `window.open` returns null, and `about:blank` replaces the page or the sign in it left for.
// So a web view signs in through the page itself and opens no window.
export function openSignInWindow(): Window | null {
  const signals = visitorSignals();
  const webView = signals && (androidBrowserOf(signals.userAgent, signals.platform) === 'webview'
    || iosBrowserOf(signals.userAgent, signals.touchPoints, signals.brave)?.webView);
  if (webView) {
    return null;
  }
  const opened = window.open('', WINDOW_NAME, WINDOW_FEATURES);
  if (opened !== window) {
    return opened;
  }
  window.stop();
  return null;
}

export interface WindowMark {
  state: string;
  account: WebAccountId;
  // The sign in's return address, which a mark of an earlier release does not carry.
  redirectUri?: string;
  expiresAt: number;
}

// The answer of the sign in that expects `state`, when the page's address carries it. TensorPass returns
// the state with the code or the error. OpenRouter's docs leave the state out of a refusal only, yet its
// code came back alone on 16 November 2026, as the demo's end to end test plays it. Such an answer is taken
// only while an OpenRouter sign in marked less than SIGN_IN_WAIT_MS ago waits, since only its verifier
// trades a code: `stateless` says whether the sign in takes an answer that carries no `state`, which only
// OpenRouter sends.
export function answerIn(address: string, state: string, stateless = false): SignInResult | null {
  const params = new URL(address).searchParams;
  const code = params.get('code');
  const error = params.get('error');
  const returned = params.get('state');
  const matched = returned === state || (!returned && stateless);
  if (matched && (code || error)) {
    return { state, ...(code ? { code } : {}), ...(error ? { error } : {}) };
  }
  return null;
}

export function pendingAnswer(
  address: string,
  pending: { state: string; account: WebAccountId } | null,
): SignInResult | null {
  return pending ? answerIn(address, pending.state, pending.account === 'openrouter') : null;
}

// OpenRouter sends a refusal back to the callback address bare: its PKCE guide says the state is "Not returned when
// the user denies access" and names no `error`, and the return #1956 recorded after Deny on 28 December 2026 carried
// no parameter at all. So the return page reads an address with none of CALLBACK_PARAMS as that refusal, while an
// OpenRouter sign in marked less than SIGN_IN_WAIT_MS ago waits. Every other account sends `error` with its refusal.
export function refusalIn(
  address: string,
  pending: { state: string; account: WebAccountId } | null,
): SignInResult | null {
  const params = new URL(address).searchParams;
  if (pending?.account !== 'openrouter' || CALLBACK_PARAMS.some((name) => params.has(name))) {
    return null;
  }
  return { state: pending.state, error: 'access_denied' };
}

// Marks the popup as the one of the sign in `state`, while it is still empty and so of the page's own origin.
export function markPopup(popup: Window, state: string): void {
  attempt(() => popup.sessionStorage.setItem(POPUP_MARK, state));
}

// Whether this page runs in a window a page of its own origin opened, as the sign in's popup does. A tab the visitor
// opened has no opener, and the opener of another origin cannot be read. A Cross-Origin-Opener-Policy, of the site or
// of a page on the way, leaves the popup with no opener either, so the popup's own mark tells it from that tab (#2364).
export function openedBySite(): boolean {
  const marked = attempt(() => sessionStorage.getItem(POPUP_MARK));
  return Boolean(marked && marked === windowMark()?.state)
    || attempt(() => window.opener?.location.origin === location.origin) === true;
}

// Whether `address` is the page at `target`, whatever its query and fragment.
export function samePage(address: string, target: string): boolean {
  const [page, other] = [new URL(address), new URL(target)];
  return page.origin === other.origin && page.pathname === other.pathname;
}

// The answer a page of the site holds for the sign in `pending`: the provider's answer in the address, or OpenRouter's
// bare refusal (`refusalIn`) once the page is at the sign in's return address. A site with no `signInCallback` gets the
// sign in back on its own page, where `finishSignIn` does not run, so the site's client reads the refusal there too.
// A popup's page reads it only in the window the site opened (`opened`), and another page of the site, or a window
// mark of an earlier release, which names no return address, reads nothing.
export function returnAnswer(
  address: string,
  pending: { state: string; account: WebAccountId; redirectUri?: string } | null,
  opened = true,
): SignInResult | null {
  return pendingAnswer(address, pending) ?? (pending?.redirectUri && samePage(address, pending.redirectUri) && opened
    ? refusalIn(address, pending) : null);
}

function isResult(data: unknown): data is SignInResult & { type: string } {
  const message = data as Record<string, unknown> | null;
  return message?.type === MESSAGE_TYPE && typeof message.state === 'string';
}

// A sign in's entry in a storage, kept with the time it expires. The storage is reached inside `attempt`,
// since reading `localStorage` itself throws where the browser blocks it.
function keepEntry(storage: () => Storage, key: string, entry: object, now: number): void {
  attempt(() => storage().setItem(key, JSON.stringify({ ...entry, expiresAt: now + SIGN_IN_WAIT_MS })));
}

// The entry under `key` while it is fresh. An expired or unreadable entry, or one an earlier release kept
// without its expiry, is removed, so an abandoned sign in takes no answer of a later address.
function freshEntry<T extends { state: string }>(storage: () => Storage, key: string, now: number): T | null {
  const raw = attempt(() => storage().getItem(key));
  const entry = raw ? attempt(() => JSON.parse(raw) as (Partial<T> & { expiresAt?: unknown }) | null) : null;
  if (typeof entry?.state === 'string' && typeof entry.expiresAt === 'number' && entry.expiresAt > now) {
    return entry as T;
  }
  if (raw) {
    attempt(() => storage().removeItem(key));
  }
  return null;
}

export function markWindow(mark: Omit<WindowMark, 'expiresAt'> | null, now: number = Date.now()): void {
  if (mark) {
    keepEntry(() => localStorage, WINDOW_MARK, { state: mark.state, account: mark.account,
      redirectUri: mark.redirectUri }, now);
  } else {
    attempt(() => localStorage.removeItem(WINDOW_MARK));
  }
}

// The popup sign in this origin marked less than SIGN_IN_WAIT_MS ago, if any.
export function windowMark(now: number = Date.now()): WindowMark | null {
  return freshEntry<WindowMark>(() => localStorage, WINDOW_MARK, now);
}

// In the popup: clears the window mark, hands the answer to the page that opened it, by each way, then closes.
export function returnToOpener(result: SignInResult): void {
  markWindow(null);
  const message = { type: MESSAGE_TYPE, ...result };
  attempt(() => window.opener?.postMessage(message, location.origin));
  if (typeof BroadcastChannel === 'function') {
    const channel = new BroadcastChannel(CHANNEL_PREFIX + result.state);
    channel.postMessage(message);
    channel.close();
  }
  attempt(() => {
    localStorage.setItem(RESULT_KEY, JSON.stringify(message));
    localStorage.removeItem(RESULT_KEY);
  });
  window.close();
}

// In the opener: hears the answer of the sign in that expects `state`, from its own origin, by any of the
// three ways, until the returned function stops it.
export function listenForResult(state: string, onResult: (result: SignInResult) => void): () => void {
  const take = (data: unknown) => {
    if (isResult(data) && data.state === state) {
      onResult({ state: data.state, code: data.code, error: data.error });
    }
  };
  const onMessage = (event: MessageEvent) => {
    if (event.origin === location.origin) {
      take(event.data);
    }
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === RESULT_KEY && event.newValue) {
      take(attempt(() => JSON.parse(event.newValue!) as unknown));
    }
  };
  window.addEventListener('message', onMessage);
  window.addEventListener('storage', onStorage);
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL_PREFIX + state) : null;
  channel?.addEventListener('message', (event) => take(event.data));
  return () => {
    window.removeEventListener('message', onMessage);
    window.removeEventListener('storage', onStorage);
    channel?.close();
  };
}

export function keepForRedirect(pending: PendingSignIn, now: number = Date.now()): void {
  keepEntry(() => sessionStorage, REDIRECT_KEY, pending, now);
}

// The sign in this tab left for the provider's page less than SIGN_IN_WAIT_MS ago, if any. A visitor who
// came back without signing in leaves it behind until it expires.
export function redirectedSignIn(now: number = Date.now()): PendingSignIn | null {
  const pending = freshEntry<PendingSignIn>(() => sessionStorage, REDIRECT_KEY, now);
  return typeof pending?.verifier === 'string' ? pending : null;
}

export function forgetRedirected(): void {
  attempt(() => sessionStorage.removeItem(REDIRECT_KEY));
}

// Whether the page is the return of a sign in this origin started, in a popup or in the tab: the loader
// then loads the client at once, since the sign in waits for it.
export function isSignInReturn(address: string): boolean {
  return Boolean(returnAnswer(address, windowMark(), openedBySite()) ?? returnAnswer(address, redirectedSignIn()));
}

// Takes the callback's parameters out of the address bar, leaving the page where it was. A framework's router reads
// the address at load and may write it back once it hydrates, after the client built in the page took the sign in,
// as Next.js does (#1329: the client dropped them 139 ms after the load, the router wrote them back at 157 ms). So the
// page drops again, for the first seconds, the parameters it took at the values it took them, as the landing of the
// local connection drops its fragment again; a value the site sets meanwhile, under any name, stays.
export function cleanAddress(): void {
  const taken = new Map([...new URL(location.href).searchParams].filter(([name]) => CALLBACK_PARAMS.includes(name)));
  history.replaceState(history.state, '', withoutCallback(location.href).toString());
  if (taken.size > 0) {
    againForFirstSeconds(() => dropTaken(taken));
  }
}

// Drops the parameters still at the values the page took, and writes the address only when it held one. A page that
// went away reads no address, which ends the watch.
function dropTaken(taken: Map<string, string>): boolean {
  const href = attempt(() => location.href);
  if (href === undefined) {
    return false;
  }
  const url = new URL(href);
  const params = [...url.searchParams];
  const kept = params.filter(([name, value]) => taken.get(name) !== value);
  if (kept.length < params.length) {
    url.search = new URLSearchParams(kept).toString();
    history.replaceState(history.state, '', url.toString());
  }
  return true;
}
