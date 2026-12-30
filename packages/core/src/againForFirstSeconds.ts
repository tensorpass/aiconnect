// The page's watch over its own address for the first seconds after it changed it. A framework's router reads the
// address as the page loads and may write it back once it hydrates, after the SDK took something out of it: Next.js
// put a landing's fragment back 4 ms after the client dropped it (measured on 20 December 2026), and a sign in's
// parameters back 18 ms after (#1329). The landing of the local connection (localConnection.ts) and the return of a
// sign in (webAccounts/signInWindow.ts) run their drop again with it.

// How long, and at which step, the task runs again.
const WATCH_MS = 10_000;
const WATCH_STEP_MS = 100;

// Sets a timer, injected so the local connection uses the page's own window.
export type SetTimer = (step: () => void, ms: number) => unknown;

/**
 * Runs `task` on the next turn of the page, then again every 100 ms for 10 seconds. A task that returns false ends
 * the watch sooner, as one whose page went away.
 */
export function againForFirstSeconds(
  task: () => boolean | void,
  setTimer: SetTimer = (step, ms) => setTimeout(step, ms),
): void {
  const until = Date.now() + WATCH_MS;
  const step = () => {
    if (task() !== false && Date.now() < until) {
      setTimer(step, WATCH_STEP_MS);
    }
  };
  setTimer(step, 0);
}
