// Where the visitor stands in the conversation log, as the follow-while-at-the-bottom rule and the
// jump-to-latest button read it. The button is the other half of that rule: scrolling up pauses the
// following, and the button offers the way back, so the two share one distance and never disagree.

// How close to the bottom, in pixels, the visitor counts as following the answer.
export const FOLLOW_DISTANCE = 56;

// The three measures of a scrolling log, as the browser reports them.
export interface LogScroll {
  scrollHeight: number;
  scrollTop: number;
  clientHeight: number;
}

// How far the visitor still has to scroll to reach the end of the conversation.
export function distanceFromBottom(log: LogScroll): number {
  return log.scrollHeight - log.scrollTop - log.clientHeight;
}

// Whether the view keeps following the answer down: the visitor stayed near the bottom.
export function followsAnswer(log: LogScroll): boolean {
  return distanceFromBottom(log) < FOLLOW_DISTANCE;
}

// Whether the jump-to-latest button shows: a conversation exists, and the visitor scrolled away
// from its end, so the following paused and the latest answer sits below.
export function showsJumpToLatest(asked: number, log: LogScroll): boolean {
  return asked > 0 && !followsAnswer(log);
}

// How the jump travels: smoothly, unless the visitor asked their system for reduced motion, where
// the log goes to its end at once.
export function jumpBehavior(reducedMotion: boolean): 'auto' | 'smooth' {
  return reducedMotion ? 'auto' : 'smooth';
}

// Whether the visitor took the log back during a jump: the smooth scroll only ever moves down, so
// moving up again is the visitor scrolling, and the jump gives way to them.
export function jumpInterrupted(jumping: boolean, previousTop: number, scrollTop: number): boolean {
  return jumping && scrollTop < previousTop - 1;
}
