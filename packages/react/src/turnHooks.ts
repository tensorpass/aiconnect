// The hooks through which a run writes the conversation's progress into the last turn, as the answer streams and the
// tools run, and the words they take back once the run ends: those streamed since the last answer the conversation
// saved belong to an answer no model reads again.

import { appendAnswer } from '@tensorpass/aiconnect';
import type { ChatGuard, ConversationHooks, ToolCall } from '@tensorpass/aiconnect';
import { withActivity } from './chatApproval.ts';
import type { ChangeActivity, UpdateTurn } from './chatApproval.ts';
import type { ChatTurn } from './useAiChat.ts';

// The hooks that write a run into the last turn, with what the run's own end takes back.
export interface TurnHooks extends Required<Pick<ConversationHooks, 'onText' | 'onToolCall' | 'onToolResult'>> {
  // A call the visitor saw on a card or as a block, which did not run: the text after it opens a paragraph too.
  callShown: () => void;
  // Changes the activity of a call of the run, which joins the turn when it shows none for the call yet.
  changeCall: (call: ToolCall, change: ChangeActivity) => void;
  // The turn with an activity for each of `calls`, the calls of the answer saved last.
  withCalls: (turn: ChatTurn, calls: ToolCall[]) => ChatTurn;
  // The conversation saved the model's answer, which holds the words streamed since the last one it saved.
  settle: () => void;
  // The answer saved last left the conversation, and its words are streamed words the model never reads again.
  unsettle: () => void;
  // The turn without the words streamed since the last answer the conversation saved, which no model reads.
  withoutUnsettled: (turn: ChatTurn) => ChatTurn;
  // The same change, made once as the run ends: the words it takes back are gone from the turn.
  takeBackText: () => (turn: ChatTurn) => ChatTurn;
}

// Words the turn shows, streamed in one paragraph, and whether the first of them opened it.
interface StreamedWords {
  words: string;
  opened: boolean;
}

// The answer without `streamed`, the last words it shows: their text, and the paragraph break the first of them
// opened, which `appendAnswer` adds after text that does not end in white space.
function withoutWords(answer: string, { words, opened }: StreamedWords): string {
  const kept = answer.slice(0, answer.length - words.length);
  return opened && kept.endsWith('\n\n') ? kept.slice(0, -2) : kept;
}

// The turn with an activity for each call of an answer, one per id. `shown` holds those the turn may show already.
function withAnswerCalls(turn: ChatTurn, calls: ToolCall[], shown: Map<string, ToolCall>, guard: ChatGuard): ChatTurn {
  return calls.reduce((kept, asked) => {
    const call = shown.get(asked.id) ?? asked;
    shown.set(call.id, call);
    return withActivity(kept, call, (activity) => activity,
      { visible: guard.toolVisible(call.name), continued: false });
  }, turn);
}

// Writes the conversation's progress into the last turn, as the answer streams and the tools run. The
// words the model writes after a tool call start a paragraph of their own: `appendAnswer` joins them after
// the same tool calls as the answer guard does, so the guard reads the answer as the turn shows it. A run's first
// words open one too, since a run that continues a turn answers the results it ends on. A call the visitor approved
// on a card keeps its activity, which the card opened. The words since the last answer the conversation saved belong
// to an answer it does not hold: once a run that fails or stops kept a message, its turn loses them, and shows what
// the model reads.
export function lastTurnHooks(updateTurn: UpdateTurn, guard: ChatGuard): TurnHooks {
  let newStep = true;
  let unsettled: StreamedWords[] = [];
  let lastSettled: StreamedWords[] = [];
  // The calls of the answer saved last that the turn shows, by id, as the hooks received them: the gate may read a
  // call without one of its arguments, as another object than the answer holds. Null before the run's first answer,
  // while its calls are those of the turn it continues.
  let answerCalls: Map<string, ToolCall> | null = null;
  const callShown = () => {
    newStep = true;
  };
  const settle = () => {
    lastSettled = unsettled;
    unsettled = [];
    answerCalls = new Map();
  };
  const changeCall = (call: ToolCall, change: ChangeActivity) => {
    const options = { visible: guard.toolVisible(call.name), continued: answerCalls === null };
    answerCalls?.set(call.id, call);
    updateTurn((turn) => withActivity(turn, call, change, options));
  };
  const withoutUnsettled = (turn: ChatTurn): ChatTurn => (
    { ...turn, answer: unsettled.reduceRight(withoutWords, turn.answer) });
  return {
    callShown,
    changeCall,
    withCalls: (turn, calls) => withAnswerCalls(turn, calls, new Map(answerCalls), guard),
    settle,
    unsettle: () => {
      unsettled = [...lastSettled, ...unsettled];
      lastSettled = [];
    },
    withoutUnsettled,
    onText: (delta) => {
      const last = unsettled.at(-1);
      if (newStep || !last) {
        unsettled.push({ words: delta, opened: newStep });
      } else {
        last.words += delta;
      }
      const opensStep = newStep;
      newStep = false;
      updateTurn((turn) => ({ ...turn, answer: appendAnswer(turn.answer, delta, opensStep) }));
    },
    onToolCall: (call) => {
      callShown();
      changeCall(call, (activity) => ({ ...activity, result: null }));
    },
    onToolResult: (call, result) => changeCall(call, (activity) => ({ ...activity, result })),
    takeBackText: () => {
      const taken = unsettled;
      unsettled = [];
      return (turn) => ({ ...turn, answer: taken.reduceRight(withoutWords, turn.answer) });
    },
  };
}
