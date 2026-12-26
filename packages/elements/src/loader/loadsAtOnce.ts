// Whether a page with only overlay stand-ins still needs the Web Components script on load: the return of a web
// sign in, a phone's hand over in the address fragment (`#tensorpass-bind=` on Android's home page landing,
// `#aiconnect-draft=` on an iPhone's Safari link), or tab state waiting in `sessionStorage` (an Android local
// connection session or its restored draft, a kept chat conversation, or an MCP task waiting to resume).

import { isSignInReturn } from '@tensorpass/aiconnect';

const HAND_OVER_HASH = /^#(tensorpass-bind|aiconnect-draft)=/;
const KEPT_IN_TAB = /^(tensorpass\.localConnection($|\.draft$)|aiconnect:(chat|task):)/;

export function loadsAtOnce(address: string): boolean {
  if (HAND_OVER_HASH.test(new URL(address, 'http://localhost').hash) || isSignInReturn(address)) {
    return true;
  }
  try {
    const storage = (globalThis as { window?: Window }).window?.sessionStorage;
    for (let index = 0; storage && index < storage.length; index += 1) {
      if (KEPT_IN_TAB.test(storage.key(index) ?? '')) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}
