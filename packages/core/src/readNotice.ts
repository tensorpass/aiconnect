// How the conversation loop tells a tool source that the conversation holds the result of a call it resumed. A source
// that finds the call's task by a record in the tab keeps that record until then: while the tool list still loads, or
// the call's approval card waits, the result is in the page's memory alone, and a page that reloads fires no abort.
// The elements script and the MCP client beside it each carry their own copy of the core, so the notice goes with the
// options of `resume` under a symbol both copies read.

import { stoppedByVisitor } from './mcpTasks/taskShapes.ts';

const NOTICE = Symbol.for('@tensorpass/aiconnect/readNotice/1');

// The source sets `onRead`, and the loop calls it.
export interface ReadNotice {
  onRead?: () => void;
}

export const withReadNotice = <T extends object>(options: T, notice: ReadNotice): T => (
  { ...options, [NOTICE]: notice }
);

// Runs `drop` once the caller read the result, or as the visitor stops the call, which may already have happened. Gives
// false, and runs nothing, for a caller that sends no notice, as a site that calls `resume` itself.
export function dropOnceRead(options: { signal?: AbortSignal }, drop: () => void): boolean {
  const notice = (options as { [NOTICE]?: ReadNotice })[NOTICE];
  if (!notice) {
    return false;
  }
  const dropIfStopped = () => {
    if (stoppedByVisitor(options.signal)) {
      drop();
    }
  };
  notice.onRead = drop;
  dropIfStopped();
  options.signal?.addEventListener('abort', dropIfStopped, { once: true });
  return true;
}
