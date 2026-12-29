// The account a visitor picked once the free answers ended, kept in the tab for the page load that account may answer.
// The invitation says "Keep the conversation going", and some picks end on a new page load: AI Wallet, added and then
// reached by a reload, or a sign in that replaces the page. There, the account the visitor picked takes the free
// conversation back (useKeptConversation.ts), as it does when the sign in ends on the same page.
//
// The pick names one account, holds for as long as a sign in may take, and serves once, so a free conversation still
// reaches no account the visitor did not pick.

import type { WebAccountId } from '@tensorpass/aiconnect';
import { tabStorage } from './savedConversation.ts';

const KEY = 'aiconnect:picked';
const WALLET = 'wallet';

// As long as a sign in waits for the visitor (SIGN_IN_WAIT_MS in the core's signInWindow.ts).
export const PICK_LIFETIME_MS = 10 * 60_000;

// Keeps the pick of `account`, null for the wallet.
export function keepPick(account: WebAccountId | null): void {
  try {
    tabStorage()?.setItem(KEY, `${account ?? WALLET}:${Date.now() + PICK_LIFETIME_MS}`);
  } catch {
    // A tab whose storage is full forgets the pick, and the next page starts a new conversation.
  }
}

export function forgetPick(): void {
  tabStorage()?.removeItem(KEY);
}

// Whether the visitor picked `account`, null for the wallet, a short time ago. The pick is forgotten either way.
export function takePick(account: WebAccountId | null): boolean {
  const [picked, until] = tabStorage()?.getItem(KEY)?.split(':') ?? [];
  forgetPick();
  return picked === (account ?? WALLET) && Number(until) > Date.now();
}
