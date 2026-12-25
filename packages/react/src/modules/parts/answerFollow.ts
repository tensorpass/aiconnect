// Where the conversation's log scrolls while it follows the latest answer. The log follows the answer to its end
// while the latest turn fits in the log, so the visitor sees each line as it arrives. Once the turn grows past the
// log's height, scrolling to the end would push the question and the start of the answer out of view above, so
// the log stops at the turn's start and follows no further: the visitor reads the answer from its first line, as a
// reader of a long reply does, and scrolls down at their own pace (#1318). Reaching the end of the log again by
// scrolling follows the answer to its end from there, since the turn's start was shown once.

export interface LogSize {
  // The height of everything in the log and of its visible part, in pixels.
  scrollHeight: number;
  clientHeight: number;
}

export interface FollowStep {
  // The log's new scrollTop.
  top: number;
  // Whether the log stops following, since it shows the start of a turn taller than itself.
  stops: boolean;
}

/**
 * The scroll position of a log that follows the latest turn, whose start is `turnStart` pixels from the top of the
 * log's content. `startShown` tells whether the log already stopped at this turn's start once.
 */
export function followStep(log: LogSize, turnStart: number, startShown: boolean): FollowStep {
  const end = Math.max(0, log.scrollHeight - log.clientHeight);
  if (!startShown && turnStart < end) {
    return { top: Math.max(0, turnStart), stops: true };
  }
  return { top: end, stops: false };
}
