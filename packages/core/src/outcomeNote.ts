// How `McpToolSource` tells the conversation loop that a call did not complete, such as an MCP result marked `isError`,
// or that its outcome is unknown, as when the answer never came: the loop hands each call a note that says
// `completed`, and the source changes it. The note travels in the call's options, so a source that passes them on, as
// they are or copied, passes it too. Its key is no part of the package's interface: a site's own tool throws. The key
// is registered, so two copies of the package on one page share it, and so does the React package's source that loads
// the MCP client late (interruptedCalls.ts there).

import type { ToolCallOptions } from './types.ts';

const OUTCOME_NOTE = Symbol.for('@tensorpass/aiconnect.outcomeNote');

export interface OutcomeNote {
  outcome: 'completed' | 'failed' | undefined;
}

type NotedOptions = ToolCallOptions & { [OUTCOME_NOTE]?: OutcomeNote };

export function withOutcomeNote(options: ToolCallOptions, note: OutcomeNote): NotedOptions {
  return { ...options, [OUTCOME_NOTE]: note };
}

// Writes `failed`, or undefined for a call whose outcome is unknown.
export function noteOutcome(options: NotedOptions, outcome: 'failed' | undefined): void {
  const note = options[OUTCOME_NOTE];
  if (note) {
    note.outcome = outcome;
  }
}
