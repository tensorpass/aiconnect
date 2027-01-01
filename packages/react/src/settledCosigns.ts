// What the model reads of a call a second person settled. The conversation loop hands such a call to the site and gives
// the model "This action is waiting for approval by {name}" as its result, so the conversation goes on
// (approval/secondFactor.ts of the core). The decision comes later and reaches the card (cosignWatch.ts), so each run
// of the chat starts by writing it in the conversation too, in place of that result. A model that went on reading the
// wait told the visitor that an approved refund still waited, beside a card that showed it done, and asked the second
// person for it again, who could then approve it twice.

import { toolError } from '@tensorpass/aiconnect';
import type { ChatMessage, ToolCallOutcome } from '@tensorpass/aiconnect';
import type { ToolApproval } from './chatApproval.ts';
import type { ChatTurn } from './useAiChat.ts';

const ONLY_WHEN_ASKED = 'so it did not run. Call it again only if the visitor asks you to.';

interface Settled {
  content: string;
  outcome?: ToolCallOutcome;
}

// The result of the call, with what became of it, once its request is settled, or null while it waits and for a call no
// second person was asked about. An approved call ran on the site's server, whose result the card shows. A ticket
// expires by the clock of the page too, so the second person may have approved it in time while the visitor was away:
// its outcome is unknown, and none is written.
function settledResult({ status, ticket, result }: ToolApproval): Settled | null {
  if (!ticket) {
    return null;
  }
  const { approver } = ticket;
  switch (status) {
    case 'cosigned':
      return {
        content: `${approver} has approved this action since, and it ran.${result ? ` Its result: ${result}` : ''}`,
        outcome: 'completed',
      };
    case 'refused':
      return { content: toolError(`${approver} refused this action, ${ONLY_WHEN_ASKED}`), outcome: 'declined' };
    case 'withdrawn':
      return {
        content: toolError(`the visitor withdrew the request for approval by ${approver}, ${ONLY_WHEN_ASKED}`),
        outcome: 'declined',
      };
    case 'expired':
      return {
        content: toolError(`the time for approval by ${approver} passed with no answer in this chat. The action's `
          + 'outcome is unknown; check before doing it again.'),
      };
    default:
      return null;
  }
}

// The conversation with the result of each call `turns` show as settled by a second person in place of its wait. A
// message whose result is written already stays the same object, since the guard remembers each message once.
export function withSettledCosigns(messages: ChatMessage[], turns: ChatTurn[]): ChatMessage[] {
  const results = new Map<string, Settled>();
  for (const { call, approval } of turns.flatMap((turn) => turn.tools)) {
    const result = approval && settledResult(approval);
    if (result) {
      results.set(call.id, result);
    }
  }
  if (results.size === 0) {
    return messages;
  }
  return messages.map((message) => {
    if (message.role !== 'tool') {
      return message;
    }
    const settled = results.get(message.toolCallId);
    return !settled || settled.content === message.content ? message : { ...message, ...settled };
  });
}
