// Completed turns as the steps a runner replays: the text the model wrote before a tool call, the calls
// it made together, and the text it wrote after the last result. One unfinished call drops the whole
// request it belonged to, since a provider cannot be sent part of that request.

import type { ToolCall } from '@tensorpass/aiconnect';
import type { ChatTurn } from '@tensorpass/aiconnect-react';

export interface ReplayCall {
  call: ToolCall;
  result: string;
}

// `text` is the answer written since the previous step. `calls` asked in one model response go on
// one assistant message, and their results follow it.
export interface ReplayStep {
  text: string;
  calls: ReplayCall[];
}

// Calls the model asked for together. Undefined when one of them never finished: replaying the
// finished ones alone would look like a different request.
function callsOf(group: ChatTurn['tools']): ReplayCall[] | undefined {
  const calls: ReplayCall[] = [];
  for (const activity of group) {
    if (activity.result === null) {
      return undefined;
    }
    calls.push({ call: activity.call, result: activity.result });
  }
  return calls;
}

// Calls of one recorded model response belong together. Calls with no step keep the older rule: a
// shared recorded answer length means one request. A call that records a step never joins one that
// does not. Two calls with no recorded place stay apart, since nothing shows they were asked together.
function sameRequest(current: ChatTurn['tools'][number], next: ChatTurn['tools'][number]): boolean {
  if (current.step !== undefined || next.step !== undefined) {
    return current.step === next.step;
  }
  return current.answerBefore !== undefined && next.answerBefore === current.answerBefore;
}

// The answer only grows. `answerBefore` is how far it had grown when that call was recorded, so the
// calls of one response can note different places, and a call can note none. The text before their
// results ends at the furthest place any of them recorded. A missing place does not move that end,
// and a place behind text already replayed does not either. Undefined when nobody recorded one.
function placeOf(group: ChatTurn['tools'], boundary: number): number | undefined {
  let place = boundary;
  let recorded = false;
  for (const activity of group) {
    if (activity.answerBefore === undefined) {
      continue;
    }
    recorded = true;
    if (activity.answerBefore > place) {
      place = activity.answerBefore;
    }
  }
  return recorded ? place : undefined;
}

// The steps of one completed turn. If any call in a request has no result, that request and
// everything after it are left out. Earlier requests that finished stay, and so does the text
// written before the unfinished request.
export function replaySteps(turn: ChatTurn): ReplayStep[] {
  const steps: ReplayStep[] = [];
  let boundary = 0;
  let index = 0;
  while (index < turn.tools.length) {
    let next = index + 1;
    while (next < turn.tools.length && sameRequest(turn.tools[index], turn.tools[next])) {
      next += 1;
    }
    const group = turn.tools.slice(index, next);
    const at = placeOf(group, boundary);
    const calls = callsOf(group);
    if (!calls) {
      return [...steps, ...textOnly(turn.answer.slice(boundary, at ?? boundary))];
    }
    if (at === undefined) {
      steps.push({ text: '', calls });
    } else {
      steps.push({ text: turn.answer.slice(boundary, at), calls });
      boundary = at;
    }
    index = next;
  }
  return [...steps, ...textOnly(turn.answer.slice(boundary))];
}

function textOnly(text: string): ReplayStep[] {
  return text ? [{ text, calls: [] }] : [];
}
