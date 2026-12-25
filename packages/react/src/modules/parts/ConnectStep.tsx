// A module's connection step with the web accounts: the wallet's step of ConnectNote, with the sign ins
// under it in the same card while the wallet is missing, or the step of a sign in in progress in its place. On a site
// with a site key, the step asks the gateway whether the site gives free answers, and the empty conversation says the
// first questions are answered for free only once it confirmed them; once the free answers ended, the invitation to
// sign in takes the step's place (FreeAnswers.tsx).

import { useContext, useEffect, useLayoutEffect, useRef } from 'react';
import type { FocusEvent } from 'react';
import { useAiConnect } from '../../AiConnectProvider.tsx';
import { WebSignIns, WebSigningIn } from '../../WebAccountStep.tsx';
import { ModuleLayer } from '../moduleLayer.ts';
import { ConnectNote } from './ConnectNote.tsx';
import { answersFree, freeConfirmed, freeEnded, FreeIntro, FreeInvitation } from './FreeAnswers.tsx';

// The controls of the step, which its two shapes name the same way: the sign in the card, and the same sign in under
// the invitation's own accounts.
const CONTROL = 'a, button';

// The control the visitor is on, and the element the step shows its shape in, so that the answer that changes the
// shape can give the focus back where it was (see the layout effect below).
interface HeldControl {
  label: string;
  shownIn: Element | null;
}

export function ConnectStep({ pending, compact = false }: { pending: boolean; compact?: boolean }) {
  const { client, state } = useAiConnect();
  const { shown } = useContext(ModuleLayer);
  // The ask is made here rather than where the line shows, so that the line is never what decides whether the gateway
  // is asked (#984): on a site that refuses, nothing is promised and the invitation explains instead. The anonymous
  // offer is the page's, to the visitor it is offered to: a step that shows to a visitor whose wallet answers, and a
  // module that keeps its step mounted while it is closed, ask nothing, so no fingerprint leaves the page for a chat
  // nobody is looking at, and signing out asks again when the step shows the offer.
  useEffect(() => {
    if (state.status === 'noWallet' && shown) {
      client.confirmFreeAnswers();
    }
  }, [client, state.status, shown]);
  const held = useRef<HeldControl | null>(null);
  const hold = (event: FocusEvent<HTMLDivElement>) => {
    const control = (event.target as HTMLElement).closest(CONTROL);
    held.current = control
      ? { label: (control.textContent ?? '').trim(), shownIn: event.currentTarget.parentElement }
      : null;
  };
  // The gateway's answer arrives while the visitor may be on one of the step's controls, and it replaces the card with
  // the line, or with the invitation: the choice they were on is focused again when the new shape still shows it, and
  // the line takes the focus when the choice is gone, only when the swap itself lost it - the browser sends the focus
  // to the body when the focused element leaves the page - never when the visitor has moved the focus somewhere else.
  useLayoutEffect(() => {
    const kept = held.current;
    held.current = null;
    if (!kept || document.activeElement !== document.body) {
      return;
    }
    const shownIn = kept.shownIn;
    const same = shownIn
      ? [...shownIn.querySelectorAll<HTMLElement>(CONTROL)].find((el) => (el.textContent ?? '').trim() === kept.label)
      : undefined;
    (same ?? shownIn?.querySelector<HTMLElement>('.aic-free-intro'))?.focus({ preventScroll: true });
  });
  if (state.status === 'signingIn') {
    return <WebSigningIn account={state.account} placement="note" />;
  }
  if (state.status !== 'noWallet') {
    return <ConnectNote pending={pending} compact={compact} />;
  }
  if (freeEnded(state)) {
    return <FreeInvitation first />;
  }
  if (answersFree(state) && freeConfirmed(state)) {
    return pending ? null : <FreeIntro />;
  }
  return (
    <div className="aic-connect-card" onFocusCapture={hold}>
      <ConnectNote pending={pending} compact={compact} />
      <WebSignIns placement="note" />
    </div>
  );
}
