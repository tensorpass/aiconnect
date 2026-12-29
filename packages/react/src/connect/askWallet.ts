// The AI the visitor last picked for a client, which a step that asks the wallet again keeps, in the connect window
// and in a module's chat.

import type { AiConnect } from '@tensorpass/aiconnect';

const picked = new WeakMap<AiConnect, string | undefined>();

// Asks the wallet for the AI of a picked row, undefined for the wallet's own row.
export function askWallet(client: AiConnect, provider: string | undefined): Promise<void> {
  picked.set(client, provider);
  return client.connect({ provider });
}

export function askWalletAgain(client: AiConnect): Promise<void> {
  return client.connect({ provider: picked.get(client) });
}
