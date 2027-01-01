// The calls the Auto classifier reads as made before the one it judges, each with what became of it. Without that, a
// call the classifier blocked itself read as one that ran, so the visitor's next, clear request for it was blocked as
// a repeat (#2263). The outcome is the one the conversation recorded as it settled the call (`ToolMessage.outcome`).
// Nothing is read from a result's text, so words planted in a result cannot change it.

import type { ChatMessage, ToolCall, ToolCallOutcome } from '../types.ts';

export interface EarlierCall {
  name: string;
  arguments: Record<string, unknown>;
  // Absent for a call with no recorded outcome, as one whose answer was lost or that waits for a second person. The
  // classifier then reads the call alone, and may count it as made, since it may have acted.
  outcome?: ToolCallOutcome;
}

// The calls of the answer at `index` with their outcomes. A provider may give the calls of two answers the same id, so
// a call's result is read among the results that follow its own answer.
function callsOf(messages: ChatMessage[], index: number, calls: ToolCall[]): EarlierCall[] {
  const next = messages.findIndex((message, at) => at > index && message.role !== 'tool');
  const results = messages.slice(index + 1, next === -1 ? messages.length : next);
  return calls.map(({ id, name, arguments: args }) => {
    const result = results.find((message) => message.role === 'tool' && message.toolCallId === id);
    const outcome = result?.role === 'tool' ? result.outcome : undefined;
    return { name, arguments: args, ...(outcome && { outcome }) };
  });
}

// The calls the model asked for before `call`. The call sits in the latest answer that holds its id, since a provider
// may number its calls `call_0` in every answer, at the first call with that id, since the loop refuses a repeated id
// before the gate. A call the messages do not hold comes after all of them.
export function callsBefore(messages: ChatMessage[], call: ToolCall): EarlierCall[] {
  const callsAt = messages.map((message) => (message.role === 'assistant' ? message.toolCalls ?? [] : []));
  const latest = callsAt.findLastIndex((calls) => calls.some((each) => each.id === call.id));
  const end = latest === -1 ? messages.length : latest;
  const own = callsAt[latest] ?? [];
  return [
    ...callsAt.slice(0, end).flatMap((calls, index) => callsOf(messages, index, calls)),
    ...callsOf(messages, latest, own.slice(0, own.findIndex((each) => each.id === call.id))),
  ];
}
