// The last step of a run offers no tools, so the model has to conclude, and nothing told the model that it was
// concluding early: a model that searched one category at a time gave what it had found by then as the whole
// answer (#1146). Once tools ran, the last request says that no call is left, and asks the model to tell the
// visitor what it did not check. The note depends on what the model still had to do, since a question that
// needed exactly the steps it had is answered in full.

import type { ChatMessage } from './types.ts';

export const LAST_STEP_INSTRUCTIONS = [
  'You have no tool calls left for this question, so answer now with the results you already have.',
  'If you still had something to look up or to do, tell the visitor what you did not check or did not do,',
  'and do not present the answer as complete.',
  'If the results already answer the whole question, answer normally and do not mention this limit.',
].join(' ');

// The conversation's messages with the note after the site's own instructions. A conversation that has no
// instructions of its own gets the note as its first message.
export function withLastStepInstructions(messages: ChatMessage[]): ChatMessage[] {
  const first = messages[0];
  if (first?.role !== 'system') {
    return [{ role: 'system', content: LAST_STEP_INSTRUCTIONS }, ...messages];
  }
  return [{ role: 'system', content: `${first.content}\n\n${LAST_STEP_INSTRUCTIONS}` }, ...messages.slice(1)];
}
