// A module's connection step: the AIs the visitor may pick, the step of a sign in in progress, or what the wallet
// is doing. On a site with a site key, the empty conversation says the visitor may ask with no sign in, and once the
// free answers ended, the invitation to sign in takes the step's place (FreeAnswers.tsx), titled once a turn of the
// conversation has an answer (`answered`).

import { useAiConnect } from '../../AiConnectProvider.tsx';
import { ConnectChoices } from '../../connect/ConnectChoices.tsx';
import { WebSigningIn } from '../../WebAccountStep.tsx';
import { ConnectNote } from './ConnectNote.tsx';
import { answersFree, freeEnded, FreeIntro, FreeInvitation } from './FreeAnswers.tsx';

// The choices in the conversation, which say that the question asked first waits for them.
function ChoicesCard({ pending }: { pending: boolean }) {
  const { moduleMessages, webMessages } = useAiConnect();
  const copy = webMessages.connect;
  return (
    <section className="aic-invite" aria-label={copy.title}>
      <ConnectChoices>
        <div className="aic-invite-copy">
          <p className="aic-invite-title">{copy.title}</p>
          <p className="aic-invite-text">{pending ? moduleMessages.pendingText : copy.text}</p>
        </div>
      </ConnectChoices>
    </section>
  );
}

export function ConnectStep({ pending, compact = false, answered = false }: {
  pending: boolean;
  compact?: boolean;
  answered?: boolean;
}) {
  const { state } = useAiConnect();
  switch (state.status) {
    case 'signingIn':
      return <WebSigningIn account={state.account} placement="note" />;
    case 'disconnected':
      return <ChoicesCard pending={pending} />;
    case 'noWallet':
      if (freeEnded(state)) {
        return pending ? <FreeInvitation answered={answered} /> : <ChoicesCard pending={false} />;
      }
      if (answersFree(state)) {
        return pending ? null : <FreeIntro />;
      }
      return <ChoicesCard pending={pending} />;
    default:
      return <ConnectNote pending={pending} compact={compact} />;
  }
}
