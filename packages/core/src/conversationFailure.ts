// A conversation that failed or stopped after some of its steps ran their tools. What a tool did has happened, such as
// an order placed, so the failure carries those steps for the caller to keep in the conversation: a model asked again
// without them reads the question with no sign of the order, and places it again. `cause` is what ended the
// conversation, as the wallet, the provider or the loop threw it: an error, a guard's `GuardStop`, or the reason of the
// caller's own signal once it aborted.

import type { ChatMessage } from './types.ts';

export class ConversationFailure extends Error {
  // The messages the conversation gained in the steps that ran to their end: each answer of the model that asked for
  // tools, followed by the result of each of its calls.
  readonly steps: ChatMessage[];

  constructor(steps: ChatMessage[], cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'ConversationFailure';
    this.steps = steps;
  }
}
