// The SDK chat hook, run on a stand-in of React the way the chat hook tests do: the second question
// must be given the first turn, including where its tool call sat, and not the empty turn just added.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import type { ChatTurn } from '@tensorpass/aiconnect-react';
import type { SdkRun, SdkRunner } from './sdkRun.ts';

interface Cells {
  values: unknown[];
  cursor: number;
  effects: (() => void)[];
}

const cells: Cells = { values: [], cursor: 0, effects: [] };
Object.assign(globalThis, { sdkChatCells: cells });

const reactStandIn = `
const cells = globalThis.sdkChatCells;
export function useState(initial) {
  const index = cells.cursor++;
  if (index === cells.values.length) {
    cells.values.push(typeof initial === 'function' ? initial() : initial);
  }
  const set = (next) => { cells.values[index] = typeof next === 'function' ? next(cells.values[index]) : next; };
  return [cells.values[index], set];
}
export function useRef(initial) {
  const index = cells.cursor++;
  if (index === cells.values.length) {
    cells.values.push({ current: initial });
  }
  return cells.values[index];
}
export function useCallback(callback) {
  return callback;
}
export function useEffect(effect) {
  cells.effects.push(effect);
}
`;

const providerStandIn = `export function useAiConnect() {
  return { client: {}, state: { status: 'connected' } };
}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    const parent = context.parentURL ?? '';
    if (!parent.endsWith('/sdkMode/useSdkChat.ts')) {
      return nextResolve(specifier, context);
    }
    if (specifier === 'react') {
      return { url: `data:text/javascript,${encodeURIComponent(reactStandIn)}`, shortCircuit: true };
    }
    if (specifier === '@tensorpass/aiconnect-react') {
      return { url: `data:text/javascript,${encodeURIComponent(providerStandIn)}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { useSdkChat } = await import('./useSdkChat.ts');

function flushEffects() {
  cells.effects.splice(0).forEach((effect) => effect());
}

test('the second question receives the first completed turn and not the empty turn just added', async () => {
  const seen: { question: string; history: ChatTurn[] }[] = [];
  const runner: SdkRunner = async (run: SdkRun) => {
    seen.push({
      question: run.question,
      history: run.history.map((turn) => ({
        ...turn, tools: turn.tools.map((activity) => ({ ...activity, call: { ...activity.call } })),
      })),
    });
    if (seen.length > 1) {
      return;
    }
    run.onText('Hello');
    const call = { id: 'c1', name: 'lookup', arguments: { title: 'Piranesi' } };
    run.onToolCall(call);
    run.onToolResult(call, 'found');
    run.onText(' there');
  };
  cells.cursor = 0;
  cells.effects = [];
  const first = useSdkChat(runner, 'Be brief.');
  flushEffects();
  await first.send('Which book?');
  cells.cursor = 0;
  cells.effects = [];
  const second = useSdkChat(runner, 'Be brief.');
  flushEffects();
  await second.send('And why?');
  assert.deepEqual(seen[0].history, []);
  assert.equal(seen[1].question, 'And why?');
  assert.deepEqual(seen[1].history, [{
    question: 'Which book?',
    answer: 'Hello there',
    tools: [{ call: { id: 'c1', name: 'lookup', arguments: { title: 'Piranesi' } }, result: 'found',
      answerBefore: 'Hello'.length }],
  }]);
});

test('the next question receives an unfinished tool call with its result and place intact', async () => {
  cells.values = [];
  cells.cursor = 0;
  cells.effects = [];
  const seen: { question: string; history: ChatTurn[] }[] = [];
  const runner: SdkRunner = async (run: SdkRun) => {
    seen.push({
      question: run.question,
      history: run.history.map((turn) => ({
        ...turn, tools: turn.tools.map((activity) => ({ ...activity, call: { ...activity.call } })),
      })),
    });
    if (seen.length > 1) {
      return;
    }
    run.onText('Checking');
    run.onToolCall({ id: 'c1', name: 'lookup', arguments: { title: 'Piranesi' } });
  };
  const first = useSdkChat(runner, 'Be brief.');
  flushEffects();
  await first.send('Which book?');
  cells.cursor = 0;
  cells.effects = [];
  const second = useSdkChat(runner, 'Be brief.');
  flushEffects();
  await second.send('And why?');
  assert.deepEqual(seen[0].history, []);
  assert.equal(seen[1].question, 'And why?');
  assert.deepEqual(seen[1].history, [{
    question: 'Which book?',
    answer: 'Checking',
    tools: [{ call: { id: 'c1', name: 'lookup', arguments: { title: 'Piranesi' } }, result: null,
      answerBefore: 'Checking'.length }],
  }]);
});

test('each model step is kept on the calls the next question replays', async () => {
  cells.values = [];
  cells.cursor = 0;
  cells.effects = [];
  const seen: { question: string; history: ChatTurn[] }[] = [];
  const runner: SdkRunner = async (run: SdkRun) => {
    seen.push({
      question: run.question,
      history: run.history.map((turn) => ({
        ...turn, tools: turn.tools.map((activity) => ({ ...activity, call: { ...activity.call } })),
      })),
    });
    if (seen.length > 1) {
      return;
    }
    const lookup = { id: 'a', name: 'lookup', arguments: { title: 'Piranesi' } };
    const order = { id: 'b', name: 'order', arguments: { title: 'Piranesi' } };
    run.onToolCall(lookup, 0);
    run.onToolResult(lookup, 'one');
    run.onToolCall(order, 1);
    run.onToolResult(order, 'two');
  };
  const first = useSdkChat(runner, 'Be brief.');
  flushEffects();
  await first.send('Order it');
  cells.cursor = 0;
  cells.effects = [];
  const second = useSdkChat(runner, 'Be brief.');
  flushEffects();
  await second.send('What next?');
  assert.deepEqual(seen[1].history, [{
    question: 'Order it',
    answer: '',
    tools: [
      { call: { id: 'a', name: 'lookup', arguments: { title: 'Piranesi' } }, result: 'one', answerBefore: 0, step: 0 },
      { call: { id: 'b', name: 'order', arguments: { title: 'Piranesi' } }, result: 'two', answerBefore: 0, step: 1 },
    ],
  }]);
});
