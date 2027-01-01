// The words a site shows the visitor for a failure, in the page's language, from the failure's code
// (failures.ts of the core). Each line says what happened and what to do, with `{account}` for the account that
// answers and `{wallet}` for the wallet the visitor uses: AI Wallet in a browser with the extension, TensorPass
// in the app's browser and in a browser the app answers on the same phone. The app on the phone and an account
// signed in on the page, with no wallet, have lines of their own where the next step differs. A failure
// without a code gets the general line, since its own message is written for the site's developer.
//
// A request that reached no account fails the same way on a device without internet and on a network that blocks the
// account, so the browser's own word tells them apart: offline, the line asks to check the connection, and online, to
// try another network (#2234). A browser says it is online on a network with no internet behind it too, so that line
// names both causes.

import { failureCodeOf } from '@tensorpass/aiconnect';
import type { WalletFailureCode, WalletHost } from '@tensorpass/aiconnect';
import type { Locale } from '../pickerMessages.ts';
import { arFailures, arUnreachableOnline } from './ar.ts';
import { enFailures, enUnreachableOnline } from './en.ts';
import { frFailures, frUnreachableOnline } from './fr.ts';
import { heFailures, heUnreachableOnline } from './he.ts';
import { zhFailures, zhUnreachableOnline } from './zh.ts';

export interface FailureMessages {
  codes: Record<WalletFailureCode, string>;
  // Where the TensorPass app answers a page in another browser of the same phone.
  local: Partial<Record<WalletFailureCode, string>>;
  // Where an account signed in on the page answers, with no wallet. OpenRouter is the one such account that sells
  // credit, so the line of `account_no_credit` gives the address of its credits page.
  web: Partial<Record<WalletFailureCode, string>>;
  // A failure without a code.
  generic: string;
}

export const builtInFailureMessages: Record<Locale, FailureMessages> = {
  en: enFailures,
  fr: frFailures,
  he: heFailures,
  ar: arFailures,
  zh: zhFailures,
};

// The built in line of `provider_unreachable` for a browser that is online, by the line it takes the place of, so a
// site's own words for that code stay in both cases.
const UNREACHABLE_ONLINE = new Map([
  [enFailures.codes.provider_unreachable, enUnreachableOnline],
  [frFailures.codes.provider_unreachable, frUnreachableOnline],
  [heFailures.codes.provider_unreachable, heUnreachableOnline],
  [arFailures.codes.provider_unreachable, arUnreachableOnline],
  [zhFailures.codes.provider_unreachable, zhUnreachableOnline],
]);

// A site's own failure words laid over the built in words of the page's language, so a code its `codes` leave out
// gets the built in line, where failureText would otherwise read an undefined line and throw. A site that wrote its
// words for an earlier version lacks the codes added since, such as the free answers' of 0.1.25. The site's own
// `local`, `web` and `generic` stay as it set them.
export function failureCopyOf(locale: Locale, own: FailureMessages): FailureMessages {
  const builtIn = builtInFailureMessages[locale];
  return { ...builtIn, ...own, codes: { ...builtIn.codes, ...own.codes } };
}

// Who answered the request that failed: the wallet's host, or none for an account signed in on the page.
export interface FailureContext {
  account: string;
  host: WalletHost | null;
  messages: FailureMessages;
}

/** The name of the wallet the visitor uses, as the site names it to them. */
export function walletNameOf(host: WalletHost | null): string {
  return host === 'app' || host === 'local' ? 'TensorPass' : 'AI Wallet';
}

function lineOf(code: WalletFailureCode, { host, messages }: FailureContext): string {
  const own = host === null ? messages.web[code] : host === 'local' ? messages.local[code] : undefined;
  const line = own ?? messages.codes[code];
  const offline = globalThis.navigator?.onLine === false;
  return (code === 'provider_unreachable' && !offline && UNREACHABLE_ONLINE.get(line)) || line;
}

/** The visitor's words for a failure. */
export function failureText(error: unknown, context: FailureContext): string {
  const code = failureCodeOf(error);
  const line = code ? lineOf(code, context) : context.messages.generic;
  return line.replaceAll('{account}', context.account).replaceAll('{wallet}', walletNameOf(context.host));
}
