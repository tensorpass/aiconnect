// A conversation run by one of the AI SDKs, answered through the wallet. Each question is a run of
// the chosen SDK's own tool loop; the turns show the streamed answer and the tool calls as they
// happen, in the shape of `useAiChat`'s turns. Stop aborts the SDK, which stops the wallet's answer.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { ToolCall } from '@tensorpass/aiconnect';
import { useAiConnect } from '@tensorpass/aiconnect-react';
import type { ChatTurn } from '@tensorpass/aiconnect-react';
import type { SdkRun, SdkRunner } from './sdkRun.ts';

type TurnHooks = Pick<SdkRun, 'onText' | 'onToolCall' | 'onToolResult'>;

function lastTurnHooks(setTurns: Dispatch<SetStateAction<ChatTurn[]>>): TurnHooks {
  const update = (change: (turn: ChatTurn) => ChatTurn) => setTurns((turns) => [
    ...turns.slice(0, -1), change(turns.at(-1)!),
  ]);
  return {
    onText: (delta) => update((turn) => ({ ...turn, answer: turn.answer + delta })),
    // The length is where this call sits in the answer, so a later question can replay the text
    // that followed it after the tool result.
    onToolCall: (call, step) => update((turn) => ({
      ...turn, tools: [...turn.tools, {
        call, result: null, answerBefore: turn.answer.length, ...(step === undefined ? {} : { step }),
      }],
    })),
    onToolResult: (call: ToolCall, result) => update((turn) => ({
      ...turn, tools: turn.tools.map((activity) => (
        activity.call.id === call.id ? { ...activity, call, result } : activity
      )),
    })),
  };
}

export function useSdkChat(runner: SdkRunner, system: string) {
  const { client, state } = useAiConnect();
  const abort = useRef<AbortController | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turnsRef = useRef<ChatTurn[]>([]);
  // The callback keeps its first render, so the ref holds the turns rendered since. Reading it at
  // the start of send leaves out the empty turn appended below.
  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  const send = useCallback(async (question: string) => {
    const text = question.trim();
    if (!text) {
      return;
    }
    const history = turnsRef.current;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setError(null);
    setTurns((current) => [...current, { question: text, answer: '', tools: [] }]);
    try {
      const hooks = lastTurnHooks(setTurns);
      await runner({
        aiconnect: client, system, history, question: text, signal: controller.signal, ...hooks,
      });
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    } finally {
      setBusy(false);
    }
  }, [client, runner, system]);

  const stop = useCallback(() => abort.current?.abort(), []);

  return { turns, send, stop, busy, error, connected: state.status === 'connected' };
}
