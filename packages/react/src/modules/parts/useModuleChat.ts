// The conversation a module runs: the chat on the visitor's AI with the site's tools, plus the
// question a visitor asks before their AI is connected, with its attachments. On a site with a site key, the question
// goes out at once to TensorPass's free answers while the visitor has some left. Otherwise that question opens the
// connect window and stays on screen; it goes out on its own once the wallet connects the site or the
// visitor signs in on the page, and stays with the connection step while a sign in waits. A sign in the module did
// not see start, as one of another tab or one made while the page waited in the back/forward cache or React kept the
// module hidden, drops that question (signInStarts.ts). Signing out of a web account starts the conversation again
// from the connection step, and so does a module shown again after a sign out or another sign in it missed while React
// kept it hidden. Another iPhone browser's hand over to Safari carries that question, which comes back in Safari as a
// draft in the question box (useDraftText.ts), until a sign out. The conversation is kept for the tab's visit under a
// key named after the module's form (savedConversation.ts).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { answeringState, hasMcpTask } from '@tensorpass/aiconnect';
import type { ApprovalSetting, ConnectionState, GuardPolicy, ToolCall, ToolSource } from '@tensorpass/aiconnect';
import { useAiConnect } from '../../AiConnectProvider.tsx';
import { useChatKeptUnder, useConversationEnd } from '../../useAiChat.ts';
import { useConversationKey } from '../../useKeptConversation.ts';
import type { SiteVisitor } from '../../siteVisitor.ts';
import type { ChatVariant } from '../../savedConversation.ts';
import type { AskedQuestion, ChatTurn } from '../../useAiChat.ts';
import { mcpTools } from './mcpTools.ts';
import { SignInStarts } from './signInStarts.ts';
import { usePageNames } from './usePageNames.ts';

export interface ModuleChatOptions {
  system: string;
  tools?: ToolSource;
  mcp?: string;
  guards?: GuardPolicy;
  toolImages?: boolean;
  approval?: ApprovalSetting;
  visitor?: SiteVisitor;
  // The module's form, which names the key its conversation is kept under, or null for one that keeps none.
  variant: ChatVariant | null;
}

// The states in which the connection is still settling on its own, without the visitor.
const SETTLING = new Set<ConnectionState['status']>(['checking', 'connecting']);

// The states in which asking a question asks the wallet to connect.
const READY_TO_CONNECT = new Set<ConnectionState['status']>(['disconnected', 'error']);

// useSignInStarts follows the sign ins the module sees start (signInStarts.ts). A page the browser keeps in its
// back/forward cache, and a module React keeps hidden, see none of the sign ins made meanwhile.
function useSignInStarts(): SignInStarts {
  const { client } = useAiConnect();
  const [starts] = useState(() => new SignInStarts());
  useEffect(() => {
    const hide = () => starts.hide();
    starts.see(client.state);
    const stop = client.subscribe((next) => starts.see(next));
    window.addEventListener('pagehide', hide);
    return () => {
      stop();
      window.removeEventListener('pagehide', hide);
      hide();
    };
  }, [client, starts]);
  return starts;
}

// usePendingQuestion keeps the question asked before the connection and sends it once the site is connected. Asking is
// the visitor's one action: it asks the wallet to connect at once, or as soon as the first wallet
// check ends, and without the wallet the module's own install step shows with the question kept. A sign in the module
// did not see start drops the question. A module React shows again reads the state it missed while hidden.
function usePendingQuestion(send: (question: AskedQuestion) => Promise<void>, starts: SignInStarts) {
  const { client } = useAiConnect();
  const pending = useRef<AskedQuestion | null>(null);
  const connectAfterCheck = useRef(false);
  const [pendingQuestion, setPendingQuestion] = useState<AskedQuestion | null>(null);

  const keep = useCallback((question: AskedQuestion | null) => {
    pending.current = question;
    client.carryQuestion(question?.text ?? '');
    setPendingQuestion(question);
  }, [client]);

  useEffect(() => {
    const follow = (next: ConnectionState) => {
      const question = pending.current;
      if (question === null || SETTLING.has(next.status)) {
        return;
      }
      const afterCheck = connectAfterCheck.current;
      connectAfterCheck.current = false;
      if (starts.unseen(next)) {
        keep(null);
      } else if (answeringState(next)) {
        keep(null);
        void send(question);
      } else if (afterCheck && next.status === 'disconnected') {
        void client.connect();
      }
    };
    follow(client.state);
    return client.subscribe(follow);
  }, [client, keep, send, starts]);

  const ask = useCallback((question: string, attachments: AskedQuestion['attachments'] = []) => {
    const asked = { text: question.trim(), attachments };
    if (!asked.text && attachments.length === 0) {
      return;
    }
    const { status } = client.state;
    if (answeringState(client.state)) {
      void send(asked);
      return;
    }
    keep(asked);
    if (READY_TO_CONNECT.has(status)) {
      void client.connect();
    } else if (status === 'checking') {
      connectAfterCheck.current = true;
    }
  }, [client, keep, send]);

  const forget = useCallback(() => keep(null), [keep]);
  return { pendingQuestion, ask, forget };
}

// useCarriedDraft gives the question a hand over carried to this page, which arrives once the module is mounted. The
// server render and the first render show an empty box, and the client gives the question to the first module that
// listens. The hook returns the question with the function that drops it.
function useCarriedDraft(): [string, () => void] {
  const { client } = useAiConnect();
  const [draft, setDraft] = useState('');
  useEffect(() => client.onCarriedQuestion(setDraft), [client]);
  return [draft, useCallback(() => setDraft(''), [])];
}

// The refusals that end TensorPass's free answers on the page (freeAnswers.ts of the core).
const FREE_ENDED = new Set<string>(['free_used', 'free_busy', 'free_refused']);

// The refusals that say something is used up, which the chat tells the visitor without the red of a failure.
const USED_UP = new Set<string>([
  ...FREE_ENDED, 'free_week_used', 'plan_inactive', 'plan_budget_spent', 'plan_level_not_included', 'account_no_credit',
  'account_limit', 'site_busy', 'site_daily_limit',
]);

/** Whether the answer stopped at a limit or without credit, where nothing broke. */
export const usedUp = (refusal: string | null): boolean => refusal !== null && USED_UP.has(refusal);

/** Whether the answer failed because TensorPass's free answers ended, which the invitation to sign in says. */
export const endedFree = (refusal: string | null): boolean => refusal !== null && FREE_ENDED.has(refusal);

interface FreeEndChat {
  refusal: string | null;
  turns: ChatTurn[];
  dropFailedTurn: () => void;
}

// A question the free answers refused waits for the visitor's AI. Refused before any text, it takes the place of
// its failed turn: the connection step shows the invitation to sign in under it, and it goes out once the visitor
// signs in. Refused once its tools ran, as when the gateway counted the step that asked for them, its turn keeps
// their results, the invitation shows under it, and it continues once the wallet or an account answers the page,
// as Try again would continue it. A free answer never continues it, so a refusal cannot repeat. A new question, a
// new conversation or a sign in the module did not see start drops that wait, and so does a page the back/forward
// cache gives back, whose chat takes back the tab's conversation in place of the turn that waited
// (useKeptConversation.ts). The hook returns the function that drops it.
function useFreeEnd({ refusal, turns, dropFailedTurn }: FreeEndChat,
  ask: (question: string, attachments?: AskedQuestion['attachments']) => void, continueTurn: () => Promise<void>,
  starts: SignInStarts) {
  const { client } = useAiConnect();
  const waiting = useRef(false);
  useEffect(() => {
    const last = turns.at(-1);
    if (!endedFree(refusal) || !last) {
      // The wait ends with the refusal it answers, which the chat drops as it starts again.
      waiting.current = false;
      return;
    }
    if (last.failed && !last.answer) {
      dropFailedTurn();
      ask(last.question, last.attachments);
    } else if (!last.failed) {
      waiting.current = true;
    }
  }, [refusal, turns, dropFailedTurn, ask]);
  useEffect(() => {
    const follow = (next: ConnectionState) => {
      if (waiting.current && next.status === 'connected') {
        waiting.current = false;
        if (!starts.unseen(next)) {
          void continueTurn();
        }
      }
    };
    follow(client.state);
    return client.subscribe(follow);
  }, [client, continueTurn, starts]);
  return useCallback(() => {
    waiting.current = false;
  }, []);
}

// The words of a failure kept on the turn it ended once its tools ran, with the question and the answer that turn
// showed then.
interface KeptFailure {
  text: string;
  question: string;
  answer: string;
}

interface FailureChat {
  error: string | null;
  busy: boolean;
  turns: ChatTurn[];
}

// useTurnFailures keeps the words of a failure on the turn it ended once its tools ran (#1122). The chat shows a
// failure once, under its last turn, and the next question takes it away, so such a turn, which keeps its tools'
// results, then read as done. The render that shows such a failure keeps its words by the turn's place, as React lets a
// component keep what an earlier render saw, and the module gives them for that turn while the chat shows nothing of
// its own under it, until the turn shows more of an answer, as after a sign in that continues it. A new conversation
// forgets them. A turn that failed before any tool ran is not kept here: it adds nothing to the conversation, and Try
// again asks it again.
function useTurnFailures({ error, busy, turns }: FailureChat): (index: number) => string | null {
  const [kept, setKept] = useState<ReadonlyMap<number, KeptFailure>>(() => new Map());
  const index = turns.length - 1;
  const last = turns.at(-1);
  const held = kept.get(index);
  if (!last && kept.size > 0) {
    setKept(new Map());
  } else if (last && error && !busy && !last.failed && last.tools.length > 0
    && (held?.text !== error || held.question !== last.question || held.answer !== last.answer)) {
    setKept(new Map(kept).set(index, { text: error, question: last.question, answer: last.answer }));
  }
  return useCallback((at: number) => {
    const failure = kept.get(at);
    const turn = turns[at];
    const shownByChat = at === index && (busy || error !== null);
    return failure && turn && !shownByChat && turn.question === failure.question && turn.answer === failure.answer
      ? failure.text : null;
  }, [kept, turns, index, busy, error]);
}

export function useModuleChat(options: ModuleChatOptions) {
  const { system, tools, mcp, guards, toolImages, approval, visitor, variant } = options;
  const toolSource = useMemo(() => tools ?? (mcp ? mcpTools(mcp) : undefined), [tools, mcp]);
  // The page continues a turn it takes back only for a call whose task the tab recorded on the server of `mcp`: a call
  // the server ran as no task costs no request of the visitor's account and loads no MCP client.
  const holds = useMemo(() => (tools || !mcp ? undefined : (call: ToolCall, conversationId: string | undefined) => (
    conversationId !== undefined && hasMcpTask(mcp, { callId: call.id, conversationId })
  )), [tools, mcp]);
  const keptAs = useConversationKey(variant, system);
  const { chat, continueTurn, signedOut } = useChatKeptUnder(
    // AnswerText draws a link only where `linkAllowed` says so, and no image and no HTML of an answer.
    { system, tools: toolSource, guards, foreignAddresses: 'text', toolImages, approval, visitor }, keptAs, holds,
  );
  const starts = useSignInStarts();
  const { pendingQuestion, ask: askNow, forget } = usePendingQuestion(chat.send, starts);
  const [draft, dropDraft] = useCarriedDraft();
  const { turns, reset: resetChat, dropFailedTurn } = chat;
  const dropWait = useFreeEnd(chat, askNow, continueTurn, starts);

  const ask = useCallback((question: string, attachments?: AskedQuestion['attachments']) => {
    dropWait();
    askNow(question, attachments);
  }, [dropWait, askNow]);

  const reset = useCallback(() => {
    dropWait();
    resetChat();
    forget();
  }, [dropWait, resetChat, forget]);
  // The chat starts again as the sign in that answered it ends or its visitor leaves the site's account (useAiChat.ts),
  // and the question it kept, the wait for a sign in and the question a hand over carried go with it.
  const dropQuestions = useCallback(() => {
    dropWait();
    forget();
    dropDraft();
  }, [dropWait, forget, dropDraft]);
  useConversationEnd(visitor, dropQuestions);

  // Try again. A turn that failed before any of its tools ran is asked again in its place through `ask`, which
  // connects the site first when the visitor's AI left the page; the chat continues a turn whose tools ran.
  const retry = useCallback(() => {
    const last = turns.at(-1);
    if (last?.failed) {
      dropFailedTurn();
      ask(last.question, last.attachments);
    } else if (last) {
      void continueTurn();
    }
  }, [turns, ask, dropFailedTurn, continueTurn]);

  const names = usePageNames(system, turns);
  // A sign-out notice describes the current connection, not a permanent error on the order card.
  const failureOf = useTurnFailures(signedOut ? { ...chat, error: null } : chat);
  const retryAnswer = signedOut ? undefined : retry;
  return { ...chat, ask, reset, retry, retryAnswer, pendingQuestion, draft, keptAs, names, failureOf };
}

export type ModuleChat = ReturnType<typeof useModuleChat>;
