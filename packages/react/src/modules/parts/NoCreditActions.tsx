// The ways on from an answer refused for credit on a web account that sells credit, OpenRouter's: a link to the
// account's credits page, and Use another account, which signs out of it and brings the connection step back.
// An account the wallet holds keeps the error's words alone, since the visitor tops it up in the wallet.

import { WEB_ACCOUNT_NAMES } from '@tensorpass/aiconnect';
import type { WalletFailureCode } from '@tensorpass/aiconnect';
import { useAiConnect } from '../../AiConnectProvider.tsx';
import { withAccount } from '../../webAccountMessages.ts';

const NO_CREDIT: WalletFailureCode = 'account_no_credit';

export function NoCreditActions({ refusal }: { refusal: WalletFailureCode | null }) {
  const { client, state, webMessages } = useAiConnect();
  const account = state.status === 'connected' ? state.account : undefined;
  const creditsPage = refusal === NO_CREDIT && account ? client.creditsPage() : null;
  if (!account || !creditsPage) {
    return null;
  }
  return (
    <>
      <a className="aic-text-button" href={creditsPage} target="_blank" rel="noopener noreferrer">
        {withAccount(webMessages.credit.add, WEB_ACCOUNT_NAMES[account])}
      </a>
      <button type="button" className="aic-text-button" onClick={() => void client.signOut()}>
        {webMessages.credit.otherAccount}
      </button>
    </>
  );
}
