// Says the finished answer to a screen reader. The answer streams into a region that is busy, and NVDA never says what
// a busy region gained, even once it stops being busy. Said as it streams, each piece would repeat its line from the
// start. So a module draws this region beside the busy one, and it gets the whole answer once, as the answer ends. It
// is polite, so it waits for what the screen reader is saying. It empties soon after, so a visitor who reads the page
// line by line does not meet the answer twice. An answer the visitor stopped, one that failed, which has its own alert,
// and a conversation the page took back say nothing.

import { useEffect, useRef, useState } from 'react';
import type { ModuleChat } from './useModuleChat.ts';
import { spokenAnswer } from './spokenAnswer.ts';
import { answerIsSaid } from './useRegionBusy.ts';

// Long enough for a screen reader to read the region, which it does as the region changes.
const SHOWN_MS = 1000;

export interface AnswerAnnouncementProps {
  chat: Pick<ModuleChat, 'busy' | 'turns' | 'error'>;
}

export function AnswerAnnouncement({ chat: { busy, turns, error } }: AnswerAnnouncementProps) {
  const [lines, setLines] = useState<string[]>([]);
  const wasBusy = useRef(false);
  useEffect(() => {
    const ended = wasBusy.current && !busy;
    wasBusy.current = busy;
    if (ended && answerIsSaid({ turns, error })) {
      setLines(spokenAnswer(turns.at(-1)!.answer));
    }
  }, [busy, turns, error]);
  useEffect(() => {
    if (lines.length === 0) {
      return undefined;
    }
    const timer = setTimeout(() => setLines([]), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [lines]);
  return (
    <div className="aic-visually-hidden" aria-live="polite" aria-atomic="true">
      {lines.map((line, index) => <p key={index}>{line}</p>)}
    </div>
  );
}
