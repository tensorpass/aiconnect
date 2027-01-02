// Conversation history as each SDK receives it: the same turns, checked as one script, then each
// provider's own ids, names, arguments and results. Nothing here calls a model.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModelMessage } from 'ai';
import type { ChatTurn } from '@tensorpass/aiconnect-react';
import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import type { ChatMessage, ToolCallLLMMessageOptions } from '@llamaindex/core/llms';
import { anthropicMessages } from './anthropicRun.ts';
import { googleContents } from './googleRun.ts';
import { langChainMessages } from './langChainRun.ts';
import { llamaMessages } from './llamaIndexRun.ts';
import { openAiMessages } from './openAiRun.ts';
import { vercelMessages } from './vercelAiRun.ts';

const SYSTEM = 'Be brief.';
const NEXT = 'What next?';
const LOOKUP = { id: 'a', name: 'lookup', arguments: { title: 'Piranesi' } };
const ORDER = { id: 'b', name: 'order', arguments: { title: 'Piranesi' } };

type Line = { kind: 'system' | 'user' | 'assistant'; text: string }
  | { kind: 'call'; id: string; name: string; arguments: Record<string, unknown> }
  | { kind: 'result'; id: string; text: string };

const user = (text: string): Line => ({ kind: 'user', text });
const assistant = (text: string): Line => ({ kind: 'assistant', text });
const call = (id: string, name: string): Line => ({ kind: 'call', id, name, arguments: { title: 'Piranesi' } });
const result = (id: string, text: string): Line => ({ kind: 'result', id, text });

const turn = (question: string, answer: string, tools: ChatTurn['tools'] = []): ChatTurn => ({
  question, answer, tools,
});

const PLAIN: ChatTurn[] = [
  turn('Which book?', 'Piranesi.'),
  turn('Why?', 'It is strange.'),
];

const ONE: ChatTurn[] = [turn('Which book?', 'Found it.', [
  { call: LOOKUP, result: 'found', answerBefore: 0 },
])];

const AROUND: ChatTurn[] = [turn('Which book?', 'Checking.Done.', [
  { call: LOOKUP, result: 'found', answerBefore: 'Checking.'.length },
])];

const SEQUENTIAL: ChatTurn[] = [turn('Order it', 'Checking.More.Done.', [
  { call: LOOKUP, result: 'one', answerBefore: 'Checking.'.length },
  { call: ORDER, result: 'two', answerBefore: 'Checking.More.'.length },
])];

const PARALLEL: ChatTurn[] = [turn('Both?', 'Checking.Done.', [
  { call: LOOKUP, result: 'one', answerBefore: 'Checking.'.length },
  { call: ORDER, result: 'two', answerBefore: 'Checking.'.length },
])];

const INCOMPLETE: ChatTurn[] = [turn('Look', 'Wait.secret', [
  { call: LOOKUP, result: null, answerBefore: 'Wait.'.length },
])];

const HALF: ChatTurn[] = [turn('Order it', 'Checking.Done.secret', [
  { call: LOOKUP, result: 'one', answerBefore: 'Checking.'.length },
  { call: ORDER, result: null, answerBefore: 'Checking.Done.'.length },
])];

const PARTIAL_PARALLEL: ChatTurn[] = [turn('Both?', 'Checking.secret', [
  { call: LOOKUP, result: 'one', answerBefore: 'Checking.'.length },
  { call: ORDER, result: null, answerBefore: 'Checking.'.length },
])];

const WRAP = { id: 'c', name: 'wrap', arguments: { title: 'Piranesi' } };

const THEN_PARTIAL: ChatTurn[] = [turn('Order it', 'Checking.Both.secret', [
  { call: LOOKUP, result: 'one', answerBefore: 'Checking.'.length },
  { call: ORDER, result: 'found', answerBefore: 'Checking.Both.'.length },
  { call: WRAP, result: null, answerBefore: 'Checking.Both.'.length },
])];

const UNPLACED_AFTER: ChatTurn[] = [turn('Order it', 'Checking.More.Done.', [
  { call: LOOKUP, result: 'one', answerBefore: 'Checking.'.length },
  { call: ORDER, result: 'two', answerBefore: 'Checking.More.'.length },
  { call: WRAP, result: 'wrapped' },
])];

const UNPLACED_PAIR: ChatTurn[] = [turn('Both?', 'Done.', [
  { call: LOOKUP, result: 'one' },
  { call: ORDER, result: 'two' },
])];

const UNPLACED_GAP: ChatTurn[] = [turn('Look', 'secret', [
  { call: LOOKUP, result: null },
])];

const PLACED_THEN_GAP: ChatTurn[] = [turn('Order it', 'Checking.secret', [
  { call: LOOKUP, result: 'one', answerBefore: 'Checking.'.length },
  { call: ORDER, result: null },
])];

const SEQUENTIAL_SILENT: ChatTurn[] = [turn('Order it', 'Done.', [
  { call: LOOKUP, result: 'one', answerBefore: 0, step: 0 },
  { call: ORDER, result: 'two', answerBefore: 0, step: 1 },
])];

const PARALLEL_STEPPED: ChatTurn[] = [turn('Both?', 'Checking.Done.', [
  { call: LOOKUP, result: 'one', answerBefore: 'Checking.'.length, step: 0 },
  { call: ORDER, result: 'two', answerBefore: 'Checking.'.length, step: 0 },
])];

const MIXED_STEP: ChatTurn[] = [turn('Order it', 'Done.', [
  { call: LOOKUP, result: 'one', answerBefore: 0, step: 0 },
  { call: ORDER, result: 'two', answerBefore: 0 },
])];

const STEPPED_THEN_INCOMPLETE: ChatTurn[] = [turn('Order it', 'secret', [
  { call: LOOKUP, result: 'one', answerBefore: 0, step: 0 },
  { call: ORDER, result: null, answerBefore: 0, step: 1 },
])];

const STEPPED_PARTIAL: ChatTurn[] = [turn('Both?', 'Checking.secret', [
  { call: LOOKUP, result: 'one', answerBefore: 'Checking.'.length, step: 0 },
  { call: ORDER, result: null, answerBefore: 'Checking.'.length, step: 0 },
])];

const before = 'Checking.'.length;
const between = 'Checking.Meanwhile.'.length;

const STEP_GREW: ChatTurn[] = [turn('Both?', 'Checking.Meanwhile.Done.', [
  { call: LOOKUP, result: 'one', answerBefore: before, step: 0 },
  { call: ORDER, result: 'two', answerBefore: between, step: 0 },
])];

const STEP_PLACE_LATER: ChatTurn[] = [turn('Both?', 'Checking.Done.', [
  { call: LOOKUP, result: 'one', step: 0 },
  { call: ORDER, result: 'two', answerBefore: before, step: 0 },
])];

const STEP_PLACE_FIRST: ChatTurn[] = [turn('Both?', 'Checking.Done.', [
  { call: LOOKUP, result: 'one', answerBefore: before, step: 0 },
  { call: ORDER, result: 'two', step: 0 },
])];

const STEP_BEHIND: ChatTurn[] = [turn('Order it', 'Checking.Meanwhile.Done.', [
  { call: LOOKUP, result: 'one', answerBefore: between, step: 0 },
  { call: ORDER, result: 'two', answerBefore: before, step: 1 },
])];

const STEP_GREW_PARTIAL: ChatTurn[] = [turn('Both?', 'Checking.Meanwhile.secret', [
  { call: LOOKUP, result: null, step: 0 },
  { call: ORDER, result: null, answerBefore: between, step: 0 },
])];

function spoken(lines: Line[]): Line[] {
  return lines.filter((line) => line.kind !== 'system');
}

function fromOpenAi(history: readonly ChatTurn[]): Line[] {
  return openAiMessages(SYSTEM, history, NEXT).flatMap((message): Line[] => {
    if (message.role === 'system' || message.role === 'user') {
      return [{ kind: message.role, text: String(message.content) }];
    }
    if (message.role === 'tool') {
      return [{ kind: 'result', id: message.tool_call_id, text: String(message.content) }];
    }
    if (message.role !== 'assistant') {
      return [];
    }
    const text = typeof message.content === 'string' && message.content ? [assistant(message.content)] : [];
    const calls = (message.tool_calls ?? []).flatMap((toolCall): Line[] => (toolCall.type === 'function'
      ? [{ kind: 'call', id: toolCall.id, name: toolCall.function.name,
        arguments: JSON.parse(toolCall.function.arguments) as Record<string, unknown> }]
      : []));
    return [...text, ...calls];
  });
}

function fromAnthropic(history: readonly ChatTurn[]): Line[] {
  return anthropicMessages(history, NEXT).flatMap((message): Line[] => {
    if (typeof message.content === 'string') {
      return [{ kind: message.role === 'assistant' ? 'assistant' : 'user', text: message.content }];
    }
    return message.content.flatMap((block): Line[] => {
      if (block.type === 'text') {
        return [assistant(block.text)];
      }
      if (block.type === 'tool_use') {
        return [{ kind: 'call', id: block.id, name: block.name, arguments: block.input as Record<string, unknown> }];
      }
      if (block.type === 'tool_result') {
        return [result(block.tool_use_id, typeof block.content === 'string' ? block.content : '')];
      }
      return [];
    });
  });
}

function fromGoogle(history: readonly ChatTurn[]): Line[] {
  return googleContents(history, NEXT).flatMap((content) => (content.parts ?? []).flatMap((part): Line[] => {
    if (part.functionCall) {
      return [{ kind: 'call', id: part.functionCall.id ?? '', name: part.functionCall.name ?? '',
        arguments: part.functionCall.args ?? {} }];
    }
    if (part.functionResponse) {
      return [result(part.functionResponse.id ?? '', String(part.functionResponse.response?.output ?? ''))];
    }
    if (part.text) {
      return [{ kind: content.role === 'model' ? 'assistant' : 'user', text: part.text }];
    }
    return [];
  }));
}

function fromLangChain(history: readonly ChatTurn[]): Line[] {
  return langChainMessages(SYSTEM, history, NEXT).flatMap((message): Line[] => {
    const text = typeof message.content === 'string' ? message.content : '';
    if (SystemMessage.isInstance(message)) {
      return [{ kind: 'system', text }];
    }
    if (HumanMessage.isInstance(message)) {
      return [user(text)];
    }
    if (ToolMessage.isInstance(message)) {
      return [result(message.tool_call_id, text)];
    }
    if (!AIMessage.isInstance(message)) {
      return [];
    }
    const said = text ? [assistant(text)] : [];
    const calls = (message.tool_calls ?? []).map((toolCall): Line => ({
      kind: 'call', id: toolCall.id ?? '', name: toolCall.name, arguments: toolCall.args,
    }));
    return [...said, ...calls];
  });
}

type LlamaMessage = ChatMessage<ToolCallLLMMessageOptions>;

function fromLlama(history: readonly ChatTurn[]): Line[] {
  return (llamaMessages(SYSTEM, history, NEXT) as LlamaMessage[]).flatMap((message): Line[] => {
    const options = message.options ?? {};
    if ('toolResult' in options && options.toolResult) {
      return [result(options.toolResult.id, options.toolResult.result)];
    }
    const text = typeof message.content === 'string' ? message.content : '';
    if ('toolCall' in options && Array.isArray(options.toolCall)) {
      const said = text ? [assistant(text)] : [];
      const calls = options.toolCall.flatMap((toolCall): Line[] => (typeof toolCall.input === 'string' ? [] : [{
        kind: 'call', id: toolCall.id, name: toolCall.name, arguments: toolCall.input,
      }]));
      return [...said, ...calls];
    }
    if (message.role === 'system') {
      return [{ kind: 'system', text }];
    }
    return [{ kind: message.role === 'assistant' ? 'assistant' : 'user', text }];
  });
}

function vercelContent(message: ModelMessage): Line[] {
  if (message.role === 'system') {
    return [{ kind: 'system', text: String(message.content) }];
  }
  if (message.role === 'user' && typeof message.content === 'string') {
    return [user(message.content)];
  }
  if (message.role === 'assistant' && typeof message.content === 'string') {
    return [assistant(message.content)];
  }
  if (message.role === 'assistant' && Array.isArray(message.content)) {
    return message.content.flatMap((part): Line[] => {
      if (part.type === 'text') {
        return [assistant(part.text)];
      }
      if (part.type === 'tool-call') {
        return [{ kind: 'call', id: part.toolCallId, name: part.toolName,
          arguments: part.input as Record<string, unknown> }];
      }
      return [];
    });
  }
  if (message.role === 'tool') {
    return message.content.flatMap((part): Line[] => (part.type === 'tool-result' && part.output.type === 'text'
      ? [result(part.toolCallId, part.output.value)]
      : []));
  }
  return [];
}

function fromVercel(history: readonly ChatTurn[]): Line[] {
  const sent = vercelMessages(history, NEXT);
  return 'prompt' in sent ? [user(sent.prompt)] : sent.messages.flatMap(vercelContent);
}

const providers: [string, (history: readonly ChatTurn[]) => Line[]][] = [
  ['OpenAI', fromOpenAi],
  ['Anthropic', fromAnthropic],
  ['Google', fromGoogle],
  ['LangChain', fromLangChain],
  ['LlamaIndex', fromLlama],
  ['Vercel', fromVercel],
];

function same(history: readonly ChatTurn[], expected: Line[]) {
  for (const [name, lines] of providers) {
    assert.deepEqual(spoken(lines(history)), expected, name);
  }
}

test('a later question follows the earlier answers', () => {
  same(PLAIN, [
    user('Which book?'), assistant('Piranesi.'), user('Why?'), assistant('It is strange.'), user(NEXT),
  ]);
});

test('a finished tool call is sent before the text the model wrote after it', () => {
  same(ONE, [user('Which book?'), call('a', 'lookup'), result('a', 'found'), assistant('Found it.'), user(NEXT)]);
});

test('text written before a tool call stays on that call, and text written after it follows the result', () => {
  same(AROUND, [
    user('Which book?'), assistant('Checking.'), call('a', 'lookup'), result('a', 'found'), assistant('Done.'),
    user(NEXT),
  ]);
});

test('sequential tool calls stay in separate steps', () => {
  same(SEQUENTIAL, [
    user('Order it'), assistant('Checking.'), call('a', 'lookup'), result('a', 'one'),
    assistant('More.'), call('b', 'order'), result('b', 'two'), assistant('Done.'), user(NEXT),
  ]);
});

test('sequential calls with no text between them stay apart when their steps differ', () => {
  same(SEQUENTIAL_SILENT, [
    user('Order it'), call('a', 'lookup'), result('a', 'one'), call('b', 'order'), result('b', 'two'),
    assistant('Done.'), user(NEXT),
  ]);
});

test('calls of one recorded step stay together', () => {
  same(PARALLEL_STEPPED, [
    user('Both?'), assistant('Checking.'), call('a', 'lookup'), call('b', 'order'),
    result('a', 'one'), result('b', 'two'), assistant('Done.'), user(NEXT),
  ]);
});

test('a call that records a step does not join a call that does not', () => {
  same(MIXED_STEP, [
    user('Order it'), call('a', 'lookup'), result('a', 'one'), call('b', 'order'), result('b', 'two'),
    assistant('Done.'), user(NEXT),
  ]);
});

test('a finished stepped call stays when the next step did not finish', () => {
  same(STEPPED_THEN_INCOMPLETE, [
    user('Order it'), call('a', 'lookup'), result('a', 'one'), user(NEXT),
  ]);
});

test('a stepped parallel group with one unfinished call is left out entirely', () => {
  same(STEPPED_PARTIAL, [user('Both?'), assistant('Checking.'), user(NEXT)]);
});

test('text noted by a later call in the same step stays before the tool results', () => {
  same(STEP_GREW, [
    user('Both?'), assistant('Checking.Meanwhile.'), call('a', 'lookup'), call('b', 'order'),
    result('a', 'one'), result('b', 'two'), assistant('Done.'), user(NEXT),
  ]);
});

test('a step uses a place recorded by a later call when the first call has none', () => {
  same(STEP_PLACE_LATER, [
    user('Both?'), assistant('Checking.'), call('a', 'lookup'), call('b', 'order'),
    result('a', 'one'), result('b', 'two'), assistant('Done.'), user(NEXT),
  ]);
});

test('a later call that omits its place leaves the step at the place already recorded', () => {
  same(STEP_PLACE_FIRST, [
    user('Both?'), assistant('Checking.'), call('a', 'lookup'), call('b', 'order'),
    result('a', 'one'), result('b', 'two'), assistant('Done.'), user(NEXT),
  ]);
});

test('a later step whose place is already behind the answer does not repeat that text', () => {
  same(STEP_BEHIND, [
    user('Order it'), assistant('Checking.Meanwhile.'), call('a', 'lookup'), result('a', 'one'),
    call('b', 'order'), result('b', 'two'), assistant('Done.'), user(NEXT),
  ]);
});

test('an unfinished step keeps the text up to the furthest place its calls recorded', () => {
  same(STEP_GREW_PARTIAL, [user('Both?'), assistant('Checking.Meanwhile.'), user(NEXT)]);
});

test('tool calls asked together stay on one step, and their results follow that step', () => {
  same(PARALLEL, [
    user('Both?'), assistant('Checking.'), call('a', 'lookup'), call('b', 'order'),
    result('a', 'one'), result('b', 'two'), assistant('Done.'), user(NEXT),
  ]);
});

test('a parallel group is replayed when every call in it finished', () => {
  same(PARALLEL, [
    user('Both?'), assistant('Checking.'), call('a', 'lookup'), call('b', 'order'),
    result('a', 'one'), result('b', 'two'), assistant('Done.'), user(NEXT),
  ]);
});

test('a parallel group with one unfinished call is left out entirely', () => {
  same(PARTIAL_PARALLEL, [user('Both?'), assistant('Checking.'), user(NEXT)]);
});

test('a finished step stays when a later parallel group is unfinished', () => {
  same(THEN_PARTIAL, [
    user('Order it'), assistant('Checking.'), call('a', 'lookup'), result('a', 'one'), assistant('Both.'), user(NEXT),
  ]);
});

test('a call with no recorded place does not merge earlier sequential calls', () => {
  same(UNPLACED_AFTER, [
    user('Order it'), assistant('Checking.'), call('a', 'lookup'), result('a', 'one'),
    assistant('More.'), call('b', 'order'), result('b', 'two'),
    call('c', 'wrap'), result('c', 'wrapped'), assistant('Done.'), user(NEXT),
  ]);
});

test('consecutive calls with no recorded place stay on separate steps', () => {
  same(UNPLACED_PAIR, [
    user('Both?'), call('a', 'lookup'), result('a', 'one'), call('b', 'order'), result('b', 'two'),
    assistant('Done.'), user(NEXT),
  ]);
});

test('an unfinished call with no recorded place leaves its answer text out', () => {
  same(UNPLACED_GAP, [user('Look'), user(NEXT)]);
});

test('text after a finished call is left out when the next call has no recorded place and did not finish', () => {
  same(PLACED_THEN_GAP, [
    user('Order it'), assistant('Checking.'), call('a', 'lookup'), result('a', 'one'), user(NEXT),
  ]);
});

test('a call that never finished is left out, with the text written after it', () => {
  same(INCOMPLETE, [user('Look'), assistant('Wait.'), user(NEXT)]);
});

test('replay stops at the first unfinished call', () => {
  same(HALF, [
    user('Order it'), assistant('Checking.'), call('a', 'lookup'), result('a', 'one'), assistant('Done.'), user(NEXT),
  ]);
});

test('the system prompt stays where the SDK already reads it', () => {
  assert.deepEqual(openAiMessages(SYSTEM, PLAIN, NEXT)[0], { role: 'system', content: SYSTEM });
  assert.equal(openAiMessages(SYSTEM, PLAIN, NEXT).filter((message) => message.role === 'system').length, 1);
  const chain = langChainMessages(SYSTEM, PLAIN, NEXT);
  assert.equal(chain.filter((message) => SystemMessage.isInstance(message)).length, 1);
  assert.equal(chain[0].content, SYSTEM);
  const llama = llamaMessages(SYSTEM, PLAIN, NEXT);
  assert.deepEqual(llama[0], { role: 'system', content: SYSTEM });
  assert.equal(llama.filter((message) => message.role === 'system').length, 1);
  assert.equal(anthropicMessages(PLAIN, NEXT).some((message) => message.role === 'assistant'
    && message.content === SYSTEM), false);
  assert.equal(JSON.stringify(googleContents(PLAIN, NEXT)).includes(SYSTEM), false);
  const vercel = vercelMessages(PLAIN, NEXT);
  assert.equal('prompt' in vercel, false);
  assert.equal(JSON.stringify(vercel).includes(SYSTEM), false);
});

test('the first question is still a Vercel prompt, and a later one is messages', () => {
  assert.deepEqual(vercelMessages([], 'Which book?'), { prompt: 'Which book?' });
  const sent = vercelMessages(PLAIN, NEXT);
  assert.equal('messages' in sent, true);
});

test('a tool call keeps its id, name, arguments and result in each provider', () => {
  const openai = openAiMessages(SYSTEM, ONE, NEXT);
  const asked = openai.find((message) => message.role === 'assistant');
  assert.ok(asked && asked.role === 'assistant' && asked.tool_calls?.[0]?.type === 'function');
  assert.equal(asked.tool_calls[0].id, 'a');
  assert.equal(asked.tool_calls[0].function.name, 'lookup');
  assert.equal(asked.tool_calls[0].function.arguments, '{"title":"Piranesi"}');
  const returned = openai.find((message) => message.role === 'tool');
  assert.ok(returned && returned.role === 'tool');
  assert.equal(returned.tool_call_id, 'a');
  assert.equal(returned.content, 'found');

  const anthropic = anthropicMessages(ONE, NEXT)[1];
  assert.ok(typeof anthropic.content !== 'string');
  const use = anthropic.content.find((block) => block.type === 'tool_use');
  assert.ok(use && use.type === 'tool_use');
  assert.equal(use.id, 'a');
  assert.equal(use.name, 'lookup');
  assert.deepEqual(use.input, { title: 'Piranesi' });
  const anthropicResult = anthropicMessages(ONE, NEXT)[2];
  assert.ok(typeof anthropicResult.content !== 'string');
  const toolResult = anthropicResult.content[0];
  assert.ok(toolResult.type === 'tool_result');
  assert.equal(toolResult.tool_use_id, 'a');
  assert.equal(toolResult.content, 'found');

  const google = JSON.stringify(googleContents(ONE, NEXT));
  assert.equal(google.includes('thoughtSignature'), false);
  assert.equal(google.includes('"id":"a"'), true);
  assert.equal(google.includes('"name":"lookup"'), true);
  assert.equal(google.includes('"title":"Piranesi"'), true);
  assert.equal(google.includes('"output":"found"'), true);

  const chainCall = langChainMessages(SYSTEM, ONE, NEXT).find((message) => AIMessage.isInstance(message));
  assert.ok(chainCall && AIMessage.isInstance(chainCall));
  assert.deepEqual(chainCall.tool_calls?.[0], { id: 'a', name: 'lookup', args: { title: 'Piranesi' } });
  const chainResult = langChainMessages(SYSTEM, ONE, NEXT).find((message) => ToolMessage.isInstance(message));
  assert.ok(chainResult && ToolMessage.isInstance(chainResult));
  assert.equal(chainResult.tool_call_id, 'a');
  assert.equal(chainResult.content, 'found');

  const llamaCall = llamaMessages(SYSTEM, ONE, NEXT)[2];
  assert.ok(llamaCall.options && 'toolCall' in llamaCall.options);
  assert.deepEqual(llamaCall.options.toolCall, [{ id: 'a', name: 'lookup', input: { title: 'Piranesi' } }]);
  const llamaResult = llamaMessages(SYSTEM, ONE, NEXT)[3];
  assert.ok(llamaResult.options && 'toolResult' in llamaResult.options);
  assert.deepEqual(llamaResult.options.toolResult, { id: 'a', result: 'found', isError: false });

  const vercel = vercelMessages(ONE, NEXT);
  assert.ok('messages' in vercel);
  const vercelCall = vercel.messages[1];
  assert.ok(vercelCall.role === 'assistant' && Array.isArray(vercelCall.content));
  const toolCall = vercelCall.content.find((part) => part.type === 'tool-call');
  assert.ok(toolCall && toolCall.type === 'tool-call');
  assert.equal(toolCall.toolCallId, 'a');
  assert.equal(toolCall.toolName, 'lookup');
  assert.deepEqual(toolCall.input, { title: 'Piranesi' });
  const vercelResult = vercel.messages[2];
  assert.ok(vercelResult.role === 'tool');
  assert.deepEqual(vercelResult.content[0], {
    type: 'tool-result', toolCallId: 'a', toolName: 'lookup', output: { type: 'text', value: 'found' },
  });
});

test('parallel calls share an assistant message and sequential calls do not', () => {
  const parallel = openAiMessages(SYSTEM, PARALLEL, NEXT).filter((message) => message.role === 'assistant'
    && message.tool_calls?.length);
  assert.equal(parallel.length, 1);
  assert.equal(parallel[0].role === 'assistant' ? parallel[0].tool_calls?.length : 0, 2);
  const sequential = openAiMessages(SYSTEM, SEQUENTIAL, NEXT).filter((message) => message.role === 'assistant'
    && message.tool_calls?.length);
  assert.equal(sequential.length, 2);

  const googleParallel = googleContents(PARALLEL, NEXT).filter((content) => content.role === 'model'
    && content.parts?.some((part) => part.functionCall));
  assert.equal(googleParallel.length, 1);
  assert.equal(googleParallel[0].parts?.filter((part) => part.functionCall).length, 2);
  const googleResponses = googleContents(PARALLEL, NEXT).filter((content) => content.parts?.some((part) => (
    part.functionResponse)));
  assert.equal(googleResponses.length, 1);
  assert.equal(googleResponses[0].parts?.length, 2);
});
