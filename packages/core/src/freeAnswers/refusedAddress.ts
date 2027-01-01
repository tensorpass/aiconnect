// Tells an address TensorPass's gateway refuses from a gateway out of reach. The gateway answers a page only at the
// addresses its site key names, and it refuses the preflight of any other one, as when a preview's hostname changed
// after its key was created (#2362). The browser reports that refusal as it reports a dead network, a bare TypeError.
// The gateway's OAuth discovery document answers every origin, so a page that reads it has a network that works.

import type { HttpFetch } from '../webAccounts/openAiCompatibleSession.ts';

const DISCOVERY = '/.well-known/oauth-authorization-server';
// How long the document may take to answer: the visitor's question waits for it.
const DISCOVERY_MS = 10_000;

// Whether the gateway answers this page at all. The request sets no header, so it needs no preflight.
export async function gatewayAnswers(gateway: string, send: HttpFetch): Promise<boolean> {
  try {
    return (await send(`${gateway}${DISCOVERY}`, { cache: 'no-store', signal: AbortSignal.timeout(DISCOVERY_MS) })).ok;
  } catch {
    return false;
  }
}

let warned = false;

// The visitor reads that free answers are not available here, and the site's developer reads the reason in the
// console, once a page load. A page in a sandboxed frame or opened from a file has the origin `null`.
export function warnRefusedAddress(): void {
  if (warned) {
    return;
  }
  warned = true;
  console.warn(`AI Connect: TensorPass can be reached, but it refused the free answers to this page's origin, ${
    globalThis.origin}. A site key works only on its own domain, and on http://localhost and http://127.0.0.1. Check `
    + 'the key\'s domain, or create a key for this address, at https://plan.tensorpass.app/sites.');
}
