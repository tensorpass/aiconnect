// TensorPass's plan for a visitor without the wallet. The site names itself with its public site key:
// the visitor signs in on TensorPass's page, which names the site's origin, and comes back with a code the
// page trades, with its PKCE verifier, for a plan token of a few minutes bound to the site's origin and a
// refresh token that works once. The page calls the plan's gateway with the token and asks for the plan's
// level as the model. An account without a subscription reads the plans and subscribes on TensorPass's
// billing page (tensorPassPlan.ts).
//
// Every tab of the site shares the stored tokens, and a refresh token used twice ends the sign in, so a
// renewal runs under a lock the tabs share and reads the store again first: another tab may have renewed.
// It reads the store once more when the gateway answers, since a sign in saves without the lock.
// A renewal the gateway limits, one the page cannot send, or one the gateway leaves unanswered for 30 seconds keeps
// the credential and fails with its code. The time limit also gives the lock back, so a request that hangs in one tab
// does not hold the questions of every tab.
//
// A site built by a developer of the Partner Program carries the developer's `devId`, their Solana or Bitcoin
// payout address. The sign in sends it as `dev_id`, so a new account keeps it beside the site, and every call to
// the gateway sends it in `X-TensorPass-Dev-Id`, so the gateway sees that the site still carries it. The gateway
// checks the address and pays the developer their share of the subscribers the site brought.

import type { WalletFailureCode } from '../failures.ts';
import type { ProviderSession } from '../types.ts';
import { untilStopped } from '../untilStopped.ts';
import { WalletRequestError } from '../walletProvider.ts';
import type { CredentialStore, SignedOut, WebAccount, WebAccountContext } from './webAccount.ts';
import { jsonOf, replyMessage, WEB_ACCOUNT_NAMES } from './webAccount.ts';
import { bearerOf, reaching, webChat } from './openAiCompatibleSession.ts';
import type { HttpFetch, WebSessionConfig } from './openAiCompatibleSession.ts';
import { SessionReasoning } from './reasoningDetails.ts';
import { planAccess } from './tensorPassPlan.ts';
import type { TensorPassCredential, WebCredential } from './webAccountStore.ts';

export const PLAN_GATEWAY = 'https://plan.tensorpass.app';
// The header that carries the developer's `devId` on each call to the gateway.
export const DEV_ID_HEADER = 'X-TensorPass-Dev-Id';
export type PlanLevel = 'quick' | 'smart' | 'expert';
const NAME = WEB_ACCOUNT_NAMES.tensorpass;
// A token this close to its end is renewed before the call.
const RENEW_BEFORE_MS = 60_000;
const RENEW_LOCK = 'aiconnect:tensorpass-renewal';
// How long a renewal may take, its body included: the limit of a free answer's pass (freeAnswers.ts), asked of the
// same gateway. The gateway may have spent the refresh token of a renewal cut here, and the next one then signs the
// visitor out, so the limit leaves a slow gateway ample time.
const RENEWAL_LIMIT_MS = 30_000;
// The status of a gateway that did not answer in time.
const TIMED_OUT = 504;

export interface TensorPassOptions extends WebAccountContext {
  gateway: string;
  siteKey: string;
  level: PlanLevel;
  devId?: string;
}

interface TokenEndpoint {
  url: string;
  siteKey: string;
  send: HttpFetch;
}

async function postForm(endpoint: TokenEndpoint, path: string, fields: Record<string, string>, signal?: AbortSignal) {
  return endpoint.send(`${endpoint.url}${path}`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: endpoint.siteKey, ...fields }).toString(),
  });
}

const SERVER_ERROR = 500;
const TOO_MANY_REQUESTS = 429;

// A sign in the gateway refuses has ended: the visitor signs in again. A gateway that fails is down, and one
// that asks the page to slow down keeps the sign in, so the credential stays.
function tokenFailureOf(status: number): WalletFailureCode {
  if (status >= SERVER_ERROR) {
    return 'provider_down';
  }
  return status === TOO_MANY_REQUESTS ? 'account_limit' : 'account_signed_out';
}

async function tokensOf(response: Response): Promise<TensorPassCredential> {
  const body = await jsonOf(response);
  const { access_token: accessToken, refresh_token: refreshToken, expires_in: expiresIn } = body;
  if (!response.ok || typeof accessToken !== 'string' || typeof refreshToken !== 'string') {
    throw new WalletRequestError(`${NAME}: ${replyMessage(body, `the sign in answered ${response.status}`)}`,
      response.status, undefined, tokenFailureOf(response.status));
  }
  const seconds = typeof expiresIn === 'number' ? expiresIn : 0;
  return { account: 'tensorpass', accessToken, refreshToken, expiresAt: Date.now() + seconds * 1000 };
}

// Runs the work under a lock every tab of the origin shares, where the browser has Web Locks.
function underLock<T>(work: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  return locks ? locks.request(RENEW_LOCK, work) : work();
}

function heldIn(store: CredentialStore): TensorPassCredential | null {
  const credential = store.read();
  return credential?.account === 'tensorpass' ? credential : null;
}

// Whether the store holds another credential than the one a renewal sent. A sign in in another tab saves
// without the lock, and so does a tab of a browser without Web Locks, so either may store a newer credential
// or another account while the renewal is on its way. That credential stands, and the renewal drops the
// gateway's answer.
function replaced(store: CredentialStore, sent: TensorPassCredential): boolean {
  return heldIn(store)?.refreshToken !== sent.refreshToken;
}

// The gateway's answer to a renewal: the new credential, or null for a refresh token it refuses.
async function askRenewal(
  endpoint: TokenEndpoint, held: TensorPassCredential, signal: AbortSignal,
): Promise<TensorPassCredential | null> {
  const response = await postForm(endpoint, '/oauth/token', {
    grant_type: 'refresh_token', refresh_token: held.refreshToken,
  }, signal);
  return response.status === 400 || response.status === 401 ? null : tokensOf(response);
}

// The same answer within the time limit. The wait itself follows the limit, since a body cut by it would read as an
// answer without tokens, which says the visitor is signed out (`tokensOf`).
async function renewalWithin(
  endpoint: TokenEndpoint, held: TensorPassCredential,
): Promise<TensorPassCredential | null> {
  const limit = AbortSignal.timeout(RENEWAL_LIMIT_MS);
  try {
    return await untilStopped(askRenewal(endpoint, held, limit), limit);
  } catch (failure) {
    if (limit.aborted) {
      throw new WalletRequestError(`${NAME}: the renewal got no answer in ${RENEWAL_LIMIT_MS / 1_000} seconds`,
        TIMED_OUT, undefined, 'provider_down');
    }
    throw failure;
  }
}

function refusedRenewal() {
  return new WalletRequestError('TensorPass refused the renewal', 401, undefined, 'account_signed_out');
}

// A credential that replaced the one sent is returned as it is. `stale` is the access token the
// caller found too old or refused.
function renewer(endpoint: TokenEndpoint, store: CredentialStore, onSignedOut: SignedOut) {
  return (stale: string | null) => underLock(async () => {
    const held = heldIn(store);
    if (!held || (held.accessToken !== stale && held.expiresAt - RENEW_BEFORE_MS > Date.now())) {
      return held;
    }
    // A renewal the page could not send, or that got no answer in time, leaves the credential as it was, and fails as
    // a chat call does.
    const renewed = await renewalWithin(endpoint, held);
    if (replaced(store, held)) {
      return heldIn(store);
    }
    if (!renewed) {
      onSignedOut(held);
      // The wallet may have taken over without aborting the question. Never send it without a token.
      throw refusedRenewal();
    }
    // The same sign in goes on, so the conversations the tab kept for it stay its own.
    store.renew(renewed);
    return renewed;
  });
}

// The stored token, renewed first when it is close to its end, and after a refusal.
function tokenReader(endpoint: TokenEndpoint, store: CredentialStore, onSignedOut: SignedOut) {
  const renew = renewer(endpoint, store, onSignedOut);
  return {
    current: async (): Promise<TensorPassCredential | null> => {
      const credential = heldIn(store);
      return credential && credential.expiresAt - RENEW_BEFORE_MS <= Date.now()
        ? renew(credential.accessToken) : credential;
    },
    renewed: (refused: WebCredential | null) => renew(refused?.account === 'tensorpass' ? refused.accessToken : null),
  };
}

function planSession(endpoint: TokenEndpoint, store: CredentialStore,
  config: Omit<WebSessionConfig, 'credential' | 'renew'>): ProviderSession {
  const reasoning = new SessionReasoning();
  return {
    providerId: config.providerId,
    model: config.model,
    async chat(request) {
      // Signing out can abort the question waiting for this renewal. Only that question
      // should report the refusal. Other questions keep their own cancellation reasons.
      let refused = false;
      const token = tokenReader(endpoint, store, (held) => {
        const active = !request.signal?.aborted;
        config.onRefused(held);
        refused = active && request.signal?.aborted === true;
      });
      try {
        return await webChat({ ...config, credential: token.current, renew: token.renewed }, reasoning, request);
      } catch (error) {
        if (refused && request.signal?.aborted && error === request.signal.reason) {
          throw refusedRenewal();
        }
        throw error;
      }
    },
  };
}

export function tensorPassAccount(options: TensorPassOptions): WebAccount {
  // The browser's fetch called as a method of another object throws, so it is wrapped. Every call to the
  // gateway outside the chat goes through `send`, so one the page cannot send fails as a chat call does.
  const send = reaching(NAME, options.fetch ?? ((input, init) => fetch(input, init)));
  const endpoint = { url: options.gateway, siteKey: options.siteKey, send };
  const devHeaders: Record<string, string> = options.devId ? { [DEV_ID_HEADER]: options.devId } : {};
  return {
    id: 'tensorpass',
    name: NAME,
    model: options.level,
    authorizeUrl({ redirectUri, state, challenge }) {
      const url = new URL(`${options.gateway}/signin`);
      url.search = new URLSearchParams({
        response_type: 'code', client_id: options.siteKey, redirect_uri: redirectUri, code_challenge: challenge,
        code_challenge_method: 'S256', state, ...(options.devId ? { dev_id: options.devId } : {}),
      }).toString();
      return url.toString();
    },
    async exchange({ code, verifier, redirectUri, signal }) {
      return tokensOf(await postForm(endpoint, '/oauth/token', {
        grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri,
      }, signal));
    },
    session(store, onSignedOut) {
      return planSession(endpoint, store, {
        providerId: 'tensorpass',
        providerName: NAME,
        model: options.level,
        endpoint: `${options.gateway}/v1/chat/completions`,
        headers: devHeaders,
        fetch: options.fetch,
        onRefused: onSignedOut,
      });
    },
    plan(store, onSignedOut) {
      const token = tokenReader(endpoint, store, onSignedOut);
      return planAccess({
        gateway: options.gateway, send, bearer: async () => ({ ...devHeaders, ...bearerOf(await token.current()) }),
      });
    },
    async revoke(credential) {
      if (credential.account === 'tensorpass') {
        await postForm(endpoint, '/oauth/revoke', { token: credential.refreshToken }).catch(() => undefined);
      }
    },
  };
}
