// The dark bar over the question box while the chat remembers a tool the visitor approved with "Always approve in this
// chat": it says such actions run without a card, and its button clears every one of them. The conversation stays, and
// the next action goes through the site's approval policy again. The bar stays while a choice is remembered, since a
// visitor forgets a choice nothing shows. Once cleared, it says so until the next question. That region is on the page
// before its words, so a screen reader says them as a change.

import { useState } from 'react';
import { useModuleCopy } from '../../ModuleCopyContext.ts';
import { useFocusHandoff } from '../useFocusHandoff.ts';
import type { ModuleChat } from './useModuleChat.ts';

export interface RememberedApprovalsProps {
  chat: Pick<ModuleChat, 'turns' | 'remembersApprovals' | 'clearApprovals'>;
}

export function RememberedApprovals({ chat }: RememberedApprovalsProps) {
  const { moduleMessages: copy } = useModuleCopy();
  // The number of turns when the visitor cleared the approvals: the next question or a new chat takes the words away.
  const [clearedAt, setClearedAt] = useState<number | null>(null);
  // Fewer turns than then means New chat ran, and the count is forgotten: the new chat's own questions would otherwise
  // reach the same number and bring the words back.
  if (clearedAt !== null && chat.turns.length < clearedAt) {
    setClearedAt(null);
  }
  const handoff = useFocusHandoff<HTMLButtonElement>();
  const clear = () => {
    chat.clearApprovals();
    setClearedAt(chat.turns.length);
  };
  const cleared = !chat.remembersApprovals && clearedAt === chat.turns.length;
  return (
    <>
      {chat.remembersApprovals ? (
        <div className="aic-remembered" data-active>
          <p>{copy.approvalsRemembered}</p>
          <button ref={handoff} type="button" className="aic-text-button" onClick={clear}>{copy.clearApprovals}</button>
        </div>
      ) : null}
      <div className="aic-remembered" aria-live="polite">
        {cleared ? <p>{copy.approvalsCleared}</p> : null}
      </div>
    </>
  );
}
