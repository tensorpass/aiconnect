// Whether the region an answer streams into is busy, which holds back what a screen reader says of it. An answer can
// end in the event of its last words. Were the region to stop being busy in that same step, a screen reader would say
// those words as the region's, then again from AnswerAnnouncement.tsx. So the region stays busy a moment longer after
// an answer the announcement says. After any other end, as an error, which has its own alert there, it stops at once.

import { useEffect, useState } from 'react';
import type { ModuleChat } from './useModuleChat.ts';

// Long enough for a browser to report the last words and the end of busy apart.
const HELD_MS = 500;

export type EndedAnswer = Pick<ModuleChat, 'turns' | 'error'>;

/** Whether the last answer, once it ended, is one the announcement says. */
export function answerIsSaid({ turns, error }: EndedAnswer): boolean {
  const last = turns.at(-1);
  return Boolean(last?.answer && !last.stopped && !error);
}

export function useRegionBusy({ busy, turns, error }: EndedAnswer & Pick<ModuleChat, 'busy'>): boolean {
  const [held, setHeld] = useState(busy);
  if (busy && !held) {
    setHeld(true);
  }
  useEffect(() => {
    if (busy) {
      return undefined;
    }
    const timer = setTimeout(() => setHeld(false), HELD_MS);
    return () => clearTimeout(timer);
  }, [busy]);
  return busy || (held && answerIsSaid({ turns, error }));
}
