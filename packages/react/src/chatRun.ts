// The run of one question of a chat, from the moment it is sent to its outcome: the answer as it streams and the
// tools as they run, written into the last turn; the guard's safe answer; or the failure in the visitor's words. A
// blocked call the visitor allows anyway continues the last turn with the same run's machinery, and so does Try again
// once an answer failed after its tools ran. The conversation is kept in `transcript`: each step whose tools ran as it
// ends (the loop's `onStep`), and the answer once the run ends. What those tools did has happened, such as an order
// placed, so the steps stay whatever ends the run, a failure, a guard's stop, the visitor's stop or the page that
// goes, and the next model reads them while the turn shows them.

import type { Dispatch, RefObject, SetStateAction } from 'react';
import {
  appendAnswer, failureCodeOf, GuardStop, runConversation, takesToolImages, toolResultsForModel,
} from '@tensorpass/aiconnect';
import type {
  AiConnect, ApprovalMemory, ApprovalSetting, ChatGuard, ChatMessage, ConnectionState, ContentPart, ConversationHooks,
  ConversationOptions, ProviderSession, ReadableParts, ToolCall, ToolSource, WalletFailureCode,
} from '@tensorpass/aiconnect';
import { partsForModel, UNKNOWN_READS } from '@tensorpass/aiconnect/attachments';
import { runApproval, withActivity } from './chatApproval.ts';
import { failureText } from './messages.ts';
import type { FailureMessages, ModuleMessages } from './messages.ts';
import { withinRequestBudget } from './transcriptBudget.ts';
import type { AskedQuestion, ChatTurn, ToolActivity } from './useAiChat.ts';

function updateLast(turns: ChatTurn[], change: (turn: ChatTurn) => ChatTurn): ChatTurn[] {
  return [...turns.slice(0, -1), change(turns.at(-1)!)];
}

// The answer a chat runs, which `stop`, `reset` and the next run stop: its controller, and the end of its run once it
// wrote what it keeps. `asKept` gives its turn as the conversation keeps it should the page go while it runs, once the
// run started.
export interface RunningAnswer {
  controller: AbortController;
  ended: Promise<void>;
  asKept?: (turn: ChatTurn) => ChatTurn;
}

interface TurnWrites {
  updateTurn: (change: (turn: ChatTurn) => ChatTurn) => void;
  keep: (messages: ChatMessage[]) => void;
}

// The writes of one question's run. A run that was stopped, by `stop`, by `reset` or by a question sent while it
// ran, writes nothing more of its answer as it goes on: a session may end a stopped answer with the text it had in
// place of an error. The steps whose tools ran, and what the run's turn loses once it stopped, go through `lasting`,
// which a conversation that started again since, by `reset`, ignores. The next run waits for the stopped one to end,
// so the last turn is still the stopped run's. The run flags its turn as stopped the moment it stops, when that turn
// is still the last: a question sent while it ran stops it before adding its own turn.
interface RunWrites extends TurnWrites {
  lasting: TurnWrites;
}

interface WriteTargets {
  setTurns: Dispatch<SetStateAction<ChatTurn[]>>;
  transcript: RefObject<ChatMessage[]>;
  // Counts the writes to the transcript, so the chat renders and keeps the conversation after each one.
  setTranscriptWrites: Dispatch<SetStateAction<number>>;
  // Counts the times the conversation started again.
  restarts: RefObject<number>;
}

function turnWrites({ setTurns, transcript, setTranscriptWrites }: WriteTargets, live: () => boolean): TurnWrites {
  return {
    updateTurn: (change) => {
      if (live()) {
        setTurns((current) => updateLast(current, change));
      }
    },
    keep: (messages) => {
      if (live()) {
        transcript.current = [...transcript.current, ...messages];
        setTranscriptWrites((count) => count + 1);
      }
    },
  };
}

// The writes of a run on `targets`. A run stopped while it waited for the run it stopped to end starts stopped.
function runWrites(signal: AbortSignal, targets: WriteTargets): RunWrites {
  const flagStopped = () => targets.setTurns((current) => updateLast(current, (turn) => ({
    // A card that waited has nothing left to answer, so it loses `decide`.
    ...turn, stopped: true, tools: turn.tools.map((activity) => ({ ...activity, decide: undefined })),
  })));
  if (signal.aborted) {
    flagStopped();
  } else {
    signal.addEventListener('abort', flagStopped, { once: true });
  }
  const conversation = targets.restarts.current;
  return {
    ...turnWrites(targets, () => !signal.aborted),
    lasting: turnWrites(targets, () => targets.restarts.current === conversation),
  };
}

// The hooks that write a run into the last turn, with what the run's own end takes back.
interface TurnHooks extends Required<Pick<ConversationHooks, 'onText' | 'onToolCall' | 'onToolResult'>> {
  // A call the visitor saw on a card or as a block, which did not run: the text after it opens a paragraph too.
  callShown: () => void;
  // A step of the run ended, and the conversation keeps its words.
  stepEnded: () => void;
  // The turn without the words streamed since the run's last step that ended, which no model reads.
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

// Writes the conversation's progress into the last turn, as the answer streams and the tools run. The
// words the model writes after a tool call start a paragraph of their own: `appendAnswer` joins them after
// the same tool calls as the answer guard does, so the guard reads the answer as the turn shows it. A run's first
// words open one too, since a run that continues a turn answers the results it ends on. A call the visitor approved
// on a card keeps its activity, which the card opened. The words since the run's last step that ended belong to a
// step the conversation does not hold: once a run that fails or stops kept a step, its turn loses them, and shows what
// the model reads.
function lastTurnHooks(updateTurn: TurnWrites['updateTurn'], guard: ChatGuard): TurnHooks {
  let newStep = true;
  let unsettled: StreamedWords[] = [];
  const callShown = () => {
    newStep = true;
  };
  const stepEnded = () => {
    unsettled = [];
  };
  const withoutUnsettled = (turn: ChatTurn): ChatTurn => (
    { ...turn, answer: unsettled.reduceRight(withoutWords, turn.answer) });
  return {
    callShown,
    stepEnded,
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
      updateTurn((turn) => withActivity(turn, call, (activity) => ({ ...activity, result: null }),
        guard.toolVisible(call.name)));
    },
    onToolResult: (call, result) => updateTurn((turn) => ({
      ...turn, tools: turn.tools.map((activity) => (activity.call.id === call.id ? { ...activity, result } : activity)),
    })),
    takeBackText: () => {
      const taken = unsettled;
      stepEnded();
      return (turn) => ({ ...turn, answer: taken.reduceRight(withoutWords, turn.answer) });
    },
  };
}

// What a chat with approval keeps across its questions: the site's setting, the conversation's memory and the way
// a blocked call is allowed anyway.
export interface ChatApproval {
  setting: ApprovalSetting;
  memory: ApprovalMemory;
  allowAnyway: (call: ToolCall) => void;
}

interface QuestionRun {
  session: ProviderSession;
  // Whether the tools' images reach the model of this question.
  toolImages: boolean;
  tools?: ToolSource;
  guard: ChatGuard;
  transcript: RefObject<ChatMessage[]>;
  // The visitor's message, or null for a run that continues the last turn.
  asked: ChatMessage | null;
  // Whether a step of the run reached the transcript, after the visitor's message.
  keptStep: boolean;
  signal: AbortSignal;
  writes: RunWrites;
  turn: TurnHooks;
  approval?: ChatApproval;
}

// `messages`, after the visitor's message when the run asked one that the transcript does not hold yet.
const withAsked = (run: QuestionRun, messages: ChatMessage[]) => [
  ...(run.asked && !run.keptStep ? [run.asked] : []), ...messages,
];

// Keeps a step that ended as it ends, the visitor's message before the run's first one: what its tools did has
// happened, so the transcript holds it whether the run goes on, fails or stops, and so does the conversation the chat
// keeps for the next page.
function keepStep(run: QuestionRun, step: ChatMessage[]) {
  run.writes.lasting.keep(withAsked(run, step));
  run.keptStep = true;
  run.turn.stepEnded();
}

// The options every run of the chat gives the conversation loop. The tools' images of earlier questions count in the
// request as the model will read them, so they give way before the visitor's attachments do.
function conversationOf(run: QuestionRun, messages: ChatMessage[]): ConversationOptions {
  const { session, tools, guard, toolImages, signal, writes, approval, turn } = run;
  const { onText, onToolCall, onToolResult, callShown } = turn;
  return {
    session, tools, guard, toolImages, signal, onText, onToolCall, onToolResult,
    onStep: (step) => keepStep(run, step),
    messages: withinRequestBudget(toolResultsForModel(messages, toolImages)),
    approval: approval && runApproval({ ...approval, guard, updateTurn: writes.updateTurn, callShown }),
  };
}

// Shows the safe answer in place of what a guard stopped: the site's own, or the module's words for a
// stopped question or answer. A stopped answer stays in the transcript as the safe answer, after the steps whose
// tools ran before it, so the model reads the exchange without the text it should not have written; a stopped
// question never reaches it. The turn keeps those steps' calls and words, and the safe answer takes the place of the
// words written since.
function showStop(stop: GuardStop, run: QuestionRun, copy: ModuleMessages) {
  const refusal = stop.reason === 'too-long' ? copy.guardTooLong : copy.guardQuestion;
  const safeAnswer = run.guard.policy.safeAnswer ?? (stop.stage === 'question' ? refusal : copy.guardAnswer);
  const takeBack = run.turn.takeBackText();
  run.writes.updateTurn((turn) => {
    const kept = takeBack(turn);
    return { ...kept, answer: appendAnswer(kept.answer, safeAnswer, true), blocked: stop.stage };
  });
  if (stop.stage === 'answer') {
    run.writes.keep(withAsked(run, [{ role: 'assistant', content: safeAnswer }]));
  }
}

// What an answer the visitor stopped, or a question sent while it ran, leaves: the steps whose tools ran are in the
// conversation with the question, so the next question's model reads what they did, such as an order placed, and the
// turn loses the words written since, which no model reads. A run stopped before any step ran its tools keeps
// nothing, and its turn keeps the words written until then.
function showStopped(run: QuestionRun) {
  if (run.keptStep) {
    run.writes.lasting.updateTurn(run.turn.takeBackText());
  }
}

// An answer that failed: its words, and its code (failures.ts of the core), by which the module offers what
// fits, such as the plans for a TensorPass account signed in on the page that has none. `cause` is what the answer
// failed with, as the wallet, the provider or the conversation loop threw it, the way `Error.cause` holds an error:
// the developer reads its message and stack, and the visitor reads `text` alone.
export interface AnswerFailure {
  text: string;
  code: WalletFailureCode | null;
  cause: unknown;
}

// What a question's run needs from the hook besides the question.
export interface SendContext {
  connection: Extract<ConnectionState, { status: 'connected' }>;
  // The site allows the tools' images.
  toolImages: boolean;
  guard: ChatGuard;
  tools?: ToolSource;
  approval?: ChatApproval;
  transcript: RefObject<ChatMessage[]>;
  setTranscriptWrites: Dispatch<SetStateAction<number>>;
  restarts: RefObject<number>;
  running: RefObject<RunningAnswer | null>;
  setTurns: Dispatch<SetStateAction<ChatTurn[]>>;
  setFailure: Dispatch<SetStateAction<AnswerFailure | null>>;
  setBusy: Dispatch<SetStateAction<boolean>>;
  copy: ModuleMessages;
  failures: { client: AiConnect; messages: FailureMessages };
}

// The words of a failed answer, from its code. An account signed in on the page answers with no wallet.
function answerFailure(reason: unknown, { connection, failures }: SendContext): AnswerFailure {
  const host = connection.account ? null : failures.client.walletHost;
  return {
    text: failureText(reason, { account: connection.providerName, host, messages: failures.messages }),
    code: failureCodeOf(reason),
    cause: reason,
  };
}

// The visitor's message: the text, then the attachments as the account that answers reads them.
async function askedMessage(
  question: AskedQuestion, reads: ReadableParts, updateTurn: RunWrites['updateTurn'],
): Promise<ChatMessage> {
  if (question.attachments.length === 0) {
    return { role: 'user', content: question.text };
  }
  const { parts, unread } = await partsForModel(question.attachments, reads);
  if (unread) {
    updateTurn((turn) => ({ ...turn, unread }));
  }
  const text: ContentPart[] = question.text ? [{ type: 'text', text: question.text }] : [];
  return { role: 'user', content: [...text, ...parts] };
}

// What the model of the question reads, once the client knows it: an account signed in on the page looks it up in
// its provider's catalog, and the question waits for that lookup, so its files and its tools' images go as the model
// reads them. A stop ends the wait at once. The run takes the session and the tools' images of that state. A state
// that left `connected` meanwhile, as after a sign out, keeps the connection the question was sent on, whose session
// then answers why it cannot.
async function settledReads(run: QuestionRun, context: SendContext): Promise<ReadableParts> {
  const settled = await context.failures.client.settledState(run.signal);
  const connection = settled.status === 'connected' ? settled : context.connection;
  run.session = connection.session;
  run.toolImages = context.toolImages && takesToolImages(connection);
  return connection.reads ?? UNKNOWN_READS;
}

// Shows an answer that failed. The steps whose tools ran before the failure are in the conversation, so the model
// reads what they did, such as an order placed, and Try again continues the turn from their results in place of
// running them again; the turn keeps their calls and loses the words written since. A question that added nothing to
// the conversation leaves its turn failed, and Try again asks it again. A run that continues a turn, after Allow
// anyway or Try again, continues an exchange the conversation already holds.
function showFailure(cause: unknown, run: QuestionRun, context: SendContext) {
  if (run.asked && !run.keptStep) {
    run.writes.updateTurn((turn) => ({ ...turn, failed: true }));
  } else {
    run.writes.updateTurn(run.turn.takeBackText());
  }
  context.setFailure(answerFailure(cause, context));
}

// Keeps the model's answer that ended the run, after the steps it kept as they ended. A session may end an answer the
// visitor stopped with the text it had, in place of an error: that text, which no model reads, is left out as for any
// stop.
function keepAnswer(run: QuestionRun, added: ChatMessage[]) {
  if (run.signal.aborted) {
    showStopped(run);
  } else {
    run.writes.keep(withAsked(run, added.slice(-1)));
  }
}

// Writes how a run ended before its answer did: stopped by the visitor or by the next run, stopped by a guard, or
// failed. The steps it ran are in the conversation already.
function showEnd(reason: unknown, run: QuestionRun, context: SendContext) {
  if (run.signal.aborted) {
    showStopped(run);
  } else if (reason instanceof GuardStop) {
    showStop(reason, run, context.copy);
  } else {
    showFailure(reason, run, context);
  }
}

// Runs `work` as the chat's one running answer and writes its outcome: the answer, the guard's safe answer, or the
// failure. Starting a run stops the one that runs, as `stop` does: it would otherwise go on writing into the new
// run's turn, and join the transcript after it once it ends. The new run starts once the stopped one kept the steps
// whose tools ran, so its model reads them, and a chat that started again meanwhile starts nothing. `turns` gives the
// turns the run starts from.
function runOnChat(context: SendContext, turns: (current: ChatTurn[]) => ChatTurn[],
  work: (run: QuestionRun) => Promise<void>): Promise<void> {
  const { running, restarts, setBusy } = context;
  const previous = running.current;
  previous?.controller.abort();
  const controller = new AbortController();
  const answer: RunningAnswer = { controller, ended: Promise.resolve() };
  running.current = answer;
  setBusy(true);
  const conversation = restarts.current;
  const begin = () => (restarts.current === conversation ? runAnswer(context, answer, turns, work) : undefined);
  answer.ended = (previous ? previous.ended.then(begin) : Promise.resolve(begin())).finally(() => {
    // A run started after a stop has taken over; its own end clears `busy`. A run that ended is no longer the one
    // `stop` or the next question stops.
    if (running.current === answer) {
      running.current = null;
      setBusy(false);
    }
  });
  return answer.ended;
}

// Runs `work` on the last turn of `turns`. Should the page go while it runs, the conversation keeps that turn as a
// stop leaves it: once a step ran its tools, without the words written since.
async function runAnswer(context: SendContext, answer: RunningAnswer, turns: (current: ChatTurn[]) => ChatTurn[],
  work: (run: QuestionRun) => Promise<void>): Promise<void> {
  const { connection, guard, tools, approval, setTurns, setFailure } = context;
  const { signal } = answer.controller;
  setFailure(null);
  setTurns(turns);
  const writes = runWrites(signal, context);
  const run: QuestionRun = { session: connection.session, toolImages: false, tools, guard, signal, writes,
    transcript: context.transcript, turn: lastTurnHooks(writes.updateTurn, guard), asked: null, keptStep: false,
    approval };
  answer.asKept = (turn) => (run.keptStep ? run.turn.withoutUnsettled(turn) : turn);
  try {
    await work(run);
  } catch (reason) {
    showEnd(reason, run, context);
  }
}

// A call stays allowed anyway from the last turn alone, so the turns before a new question lose the offer.
const withoutAllowAnyway = (turn: ChatTurn): ChatTurn => (turn.tools.some((activity) => activity.allowAnyway)
  ? { ...turn, tools: turn.tools.map((activity): ToolActivity => ({ ...activity, allowAnyway: undefined })) }
  : turn);

// Sends one question and keeps the exchange in the transcript. A question that was stopped or failed adds nothing.
export function sendQuestion(question: AskedQuestion, context: SendContext): Promise<void> {
  const turn: ChatTurn = { question: question.text, attachments: question.attachments, answer: '', tools: [] };
  return runOnChat(context, (current) => [...current.map(withoutAllowAnyway), turn], async (run) => {
    run.asked = { role: 'user', content: question.text };
    const reads = await settledReads(run, context);
    run.asked = await askedMessage(question, reads, run.writes.updateTurn);
    // A question stopped while its files were read asks the model nothing.
    run.signal.throwIfAborted();
    keepAnswer(run, await runConversation(conversationOf(run, [...context.transcript.current, run.asked])));
  });
}

// Continues the last turn from the conversation the model reads, with the tools offered, and with `allowedCall` run
// first when there is one.
function continueLast(context: SendContext, change: (turn: ChatTurn) => ChatTurn, allowedCall?: ToolCall) {
  return runOnChat(context, (current) => updateLast(current, change), async (run) => {
    await settledReads(run, context);
    keepAnswer(run, await runConversation({ ...conversationOf(run, context.transcript.current), allowedCall }));
  });
}

// Runs a call the Auto classifier blocked, once, because the visitor allowed it anyway, and continues the last turn
// with the model's answer to its result.
export function allowCall(call: ToolCall, context: SendContext): Promise<void> {
  const allowed = (turn: ChatTurn) => withActivity({ ...turn, stopped: false, failed: false }, call, (activity) => ({
    ...activity, approval: { ...activity.approval, status: 'approved' }, allowAnyway: undefined,
  }), context.guard.toolVisible(call.name));
  return continueLast(context, allowed, call);
}

// Answers the last turn again, whose answer failed once its tools ran: the conversation holds their calls and results,
// so the model answers those results, with the tools still offered, and runs none of them again.
export function continueTurn(context: SendContext): Promise<void> {
  return continueLast(context, (turn) => turn);
}
