// Tracks whether successive connected states of an AiConnect client represent the same answering
// account, a confirmed different account, or an uncertain transition (#624), without exposing credentials,
// tokens, or cross-site identifiers.

import type { AccountContinuity, ConnectionState } from './connectionState.ts';
import type { ProviderSession } from './types.ts';
import type { WebAccountId } from './webAccounts/webAccountStore.ts';

/** Internal continuity signal from the page's web account store, never exposed on ConnectionState. */
export interface WebAccountObservation {
  account: WebAccountId;
  token: string;
  // False when a credential replacement cannot distinguish same-account re-auth from another account.
  known: boolean;
}

type ObservedAccount =
  | { source: 'wallet'; session: ProviderSession; continuityId?: string }
  | { source: 'web'; account: WebAccountId; token: string };

// States whose interruption means a subsequent connected state cannot assume continuity with earlier ones.
const BREAKING = new Set<ConnectionState['status']>([
  'checking', 'connecting', 'disconnected', 'noWallet', 'error',
]);

function compareObservations(
  prev: ObservedAccount | null,
  next: ObservedAccount,
  webKnown: boolean,
): AccountContinuity {
  if (!prev) {
    return 'unknown';
  }
  if (prev.source !== next.source) {
    return 'different';
  }
  if (prev.source === 'web' && next.source === 'web') {
    if (prev.account !== next.account) {
      return 'different';
    }
    if (prev.token === next.token) {
      return 'same';
    }
    return webKnown ? 'different' : 'unknown';
  }
  if (prev.source === 'wallet' && next.source === 'wallet') {
    if (prev.session === next.session) {
      return 'same';
    }
    if (prev.continuityId !== undefined && next.continuityId !== undefined) {
      return prev.continuityId === next.continuityId ? 'same' : 'different';
    }
  }
  return 'unknown';
}

export class AccountContinuityTracker {
  private readonly walletContinuity = new WeakMap<ProviderSession, string>();
  private lastConnected: ObservedAccount | null = null;

  /** Associates a wallet session wrapper with an opaque per-link continuity handle from WalletLink. */
  rememberWalletLink(session: ProviderSession, continuityId: unknown): void {
    if (typeof continuityId === 'string' && continuityId.length > 0) {
      this.walletContinuity.set(session, continuityId);
    }
  }

  /** Annotates connected states with `accountContinuity` and resets continuity when connection breaks. */
  annotate(state: ConnectionState, web: WebAccountObservation | null): ConnectionState {
    if (state.status !== 'connected') {
      if (BREAKING.has(state.status)) {
        this.lastConnected = null;
      }
      return state;
    }
    const next: ObservedAccount = state.account
      ? { source: 'web', account: state.account, token: web?.account === state.account ? web.token : '' }
      : { source: 'wallet', session: state.session, continuityId: this.walletContinuity.get(state.session) };
    const webKnown = state.account ? (web?.account === state.account && web.known) : false;
    const accountContinuity = compareObservations(this.lastConnected, next, webKnown);
    this.lastConnected = state.account && !web ? null : next;
    return { ...state, accountContinuity };
  }
}
