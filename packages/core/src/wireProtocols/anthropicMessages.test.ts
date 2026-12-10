// Unit tests of the Anthropic Messages protocol on its own: the request as the wallet reads it, the whole answer,
// the streamed events in the order the SDKs expect them and the errors in Anthropic's shape. The SDKs that speak
// the protocol are tested through the fetch in sdkCompatibility.test.ts.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatResponse, FinishReason, ToolCall } from '../types.ts';
import { WalletRequestError } from '../walletProvider.ts';
import { anthropicMessages } from './anthropicMessages.ts';
import type { EventWriter } from './eventStream.ts';
import type { WalletAnswer } from './walletAnswer.ts';
import type { AnswerContext } from './wireProtocol.ts';

interface SentEvent {
  event?: string;
  data: Record<string, unknown>;
}

const URL_MESSAGES = new URL('https://api.anthropic.com/v1/messages');
const QUESTION = [{ role: 'user', content: 'Weather in Paris?' }];
const SCHEMA = { type: 'object', properties: { city: { type: 'string' } } };
const CONTEXT: AnswerContext = { id: 'abc', created: 0, wire: { request: { messages: [] }, stream: true } };
// The wallet names who answers before the first text; the whole answer names the model the provider reported.
const ANSWERING = { providerName: 'Claude', model: 'claude-haiku-5-5' };
const USAGE = { inputTokens: 12, outputTokens: 5, cachedInputTokens: 2 };
// Anthropic counts cached input apart, so the 12 input tokens of which 2 were cached read as 10 and 2.
const WIRE_USAGE = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 2 };
const NOTHING_COUNTED = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0 };

const weatherCall: ToolCall = { id: 'toolu_1', name: 'weather', arguments: { city: 'Paris' } };
const timeCall: ToolCall = { id: 'toolu_2', name: 'time', arguments: {} };
// A streamed tool call opens with an empty input; its arguments follow as one JSON delta.
const WEATHER_BLOCK = { type: 'tool_use', id: 'toolu_1', name: 'weather', input: {} };

function read(body: Record<string, unknown>) {
  return anthropicMessages.read(body, URL_MESSAGES);
}

function userSays(...content: Record<string, unknown>[]) {
  return { messages: [{ role: 'user', content }] };
}

function response(content: string, toolCalls?: ToolCall[]): ChatResponse {
  return {
    message: { role: 'assistant', content, ...(toolCalls ? { toolCalls } : {}) },
    finishReason: toolCalls ? 'toolCalls' : 'stop',
    model: 'claude-sonnet-5-5',
    usage: USAGE,
  };
}

// An answer that streams its texts and then gives its result, as askWallet hands it to a protocol.
function answerOf(texts: string[], result: ChatResponse): WalletAnswer {
  return {
    started: Promise.resolve(ANSWERING),
    async *texts() {
      yield* texts;
    },
    result: Promise.resolve(result),
  };
}

async function streamed(answer: WalletAnswer): Promise<SentEvent[]> {
  const events: SentEvent[] = [];
  const write: EventWriter = {
    send: (data, event) => {
      events.push({ event, data: data as Record<string, unknown> });
    },
  };
  await anthropicMessages.stream(answer, write, CONTEXT);
  return events;
}

test('the system blocks join into one system message, and thinking blocks are left out of the conversation', () => {
  const { request } = read({
    system: [{ type: 'text', text: 'Be brief. ' }, { type: 'text', text: 'Answer in French.' }],
    messages: [
      { role: 'user', content: 'Hi' },
      {
        role: 'assistant',
        content: [
          { type: 'thinking', thinking: 'The user greets me', signature: 'sig' },
          { type: 'redacted_thinking', data: 'opaque' },
          { type: 'text', text: 'Bonjour' },
        ],
      },
      { role: 'user', content: [{ type: 'text', text: 'Ça va ?' }] },
    ],
  });
  assert.deepEqual(request.messages, [
    { role: 'system', content: 'Be brief. Answer in French.' },
    { role: 'user', content: 'Hi' },
    { role: 'assistant', content: 'Bonjour' },
    { role: 'user', content: 'Ça va ?' },
  ]);
  assert.deepEqual(read({ messages: QUESTION }).request.messages, [{ role: 'user', content: 'Weather in Paris?' }]);
});

test('a user turn carries the tool results first, each named from the earlier call, then what the user wrote', () => {
  const { request } = read({
    messages: [
      ...QUESTION,
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Checking.' },
          { type: 'tool_use', id: 'toolu_1', name: 'weather', input: { city: 'Paris' } },
          { type: 'tool_use', id: 'toolu_2', name: 'time', input: {} },
        ],
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'And tomorrow?' },
          { type: 'tool_result', tool_use_id: 'toolu_2', content: '9:00' },
          {
            type: 'tool_result',
            tool_use_id: 'toolu_1',
            content: [{ type: 'text', text: '22 ' }, { type: 'text', text: 'degrees' }],
          },
        ],
      },
    ],
  });
  assert.deepEqual(request.messages.slice(1), [
    { role: 'assistant', content: 'Checking.', toolCalls: [weatherCall, timeCall] },
    { role: 'tool', toolCallId: 'toolu_2', name: 'time', content: '9:00' },
    { role: 'tool', toolCallId: 'toolu_1', name: 'weather', content: '22 degrees' },
    { role: 'user', content: 'And tomorrow?' },
  ]);
});

test('a tool result answering no earlier call, or holding an image, is refused with a 400', () => {
  const orphan = { type: 'tool_result', tool_use_id: 'toolu_9', content: 'Sunny' };
  assert.throws(() => read(userSays(orphan)), {
    name: 'WalletRequestError', status: 400, message: 'A tool result answers toolu_9, which no earlier tool call made',
  });
  const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0K' } };
  const call = { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_1', name: 'weather', input: {} }] };
  const result = { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: [image] }] };
  assert.throws(() => read({ messages: [...QUESTION, call, result] }), {
    name: 'WalletRequestError', status: 400, message: 'AI Wallet does not take images or files inside tool results',
  });
});

test('content, sources and tools the wallet cannot carry are refused with a 400 that names them', () => {
  const gif = { type: 'base64', media_type: 'image/gif', data: 'R0lG' };
  const webSearch = { type: 'web_search_20250305', name: 'web_search' };
  const refused: [Record<string, unknown>, string][] = [
    [userSays({ type: 'image', source: { type: 'file', file_id: 'file_1' } }), 'file image sources'],
    [userSays({ type: 'document', source: { type: 'url', url: 'https://example.com/menu.pdf' } }), 'url document sources'],
    [userSays({ type: 'document', source: gif }), 'image/gif files'],
    [userSays({ type: 'search_result', source: 'https://example.com', title: 'A', content: [] }), 'search_result content'],
    [{ messages: QUESTION, tools: [webSearch] }, 'the web_search_20250305 tool'],
  ];
  for (const [body, what] of refused) {
    const refusal = { name: 'WalletRequestError', status: 400, message: `AI Wallet does not take ${what}` };
    assert.throws(() => read(body), refusal);
  }
});

test('the generation settings, the tools and a JSON output format reach the wallet\'s request', () => {
  const wire = read({
    messages: QUESTION,
    max_tokens: 256,
    temperature: 0.2,
    top_p: 0.9,
    stop_sequences: ['END'],
    stream: true,
    tools: [
      { name: 'weather', description: 'Weather of a city', input_schema: SCHEMA },
      { type: 'custom', name: 'time' },
    ],
    tool_choice: { type: 'tool', name: 'weather' },
    output_config: { format: { type: 'json_schema', schema: SCHEMA } },
  });
  assert.equal(wire.stream, true);
  // A tool declared without a description or a schema takes an empty one and no parameters.
  assert.deepEqual(wire.request.tools, [
    { name: 'weather', description: 'Weather of a city', inputSchema: SCHEMA },
    { name: 'time', description: '', inputSchema: { type: 'object', properties: {} } },
  ]);
  assert.deepEqual(wire.request.options, {
    maxTokens: 256,
    temperature: 0.2,
    topP: 0.9,
    stop: ['END'],
    toolChoice: { name: 'weather' },
    responseFormat: { type: 'json', schema: SCHEMA },
  });
});

test('each tool choice maps to the shared one, and the older output_format still asks for JSON', () => {
  const choices: [string, string][] = [['auto', 'auto'], ['any', 'required'], ['none', 'none']];
  for (const [type, toolChoice] of choices) {
    assert.equal(read({ messages: QUESTION, tool_choice: { type } }).request.options?.toolChoice, toolChoice, type);
  }
  const legacy = read({ messages: QUESTION, output_format: { type: 'json_schema', schema: SCHEMA } });
  assert.deepEqual(legacy.request.options?.responseFormat, { type: 'json', schema: SCHEMA });
  const plain = read({ messages: QUESTION });
  assert.equal(plain.stream, false);
  assert.equal(plain.request.tools, undefined);
  assert.equal(plain.request.options?.toolChoice, undefined);
  assert.equal(plain.request.options?.responseFormat, undefined);
});

test('a whole answer gives its text, then a tool_use block per call, with cached input counted apart', () => {
  assert.deepEqual(anthropicMessages.body(response('Checking.', [weatherCall, timeCall]), CONTEXT), {
    id: 'msg_abc',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content: [
      { type: 'text', text: 'Checking.' },
      { type: 'tool_use', id: 'toolu_1', name: 'weather', input: { city: 'Paris' } },
      { type: 'tool_use', id: 'toolu_2', name: 'time', input: {} },
    ],
    stop_reason: 'tool_use',
    stop_sequence: null,
    usage: WIRE_USAGE,
  });
});

test('each finish reason becomes the stop reason Anthropic names, and an empty answer has no content block', () => {
  const reasons: [FinishReason, string][] = [
    ['stop', 'end_turn'], ['length', 'max_tokens'], ['toolCalls', 'tool_use'], ['contentFilter', 'refusal'],
  ];
  for (const [finishReason, stopReason] of reasons) {
    const body = anthropicMessages.body({ ...response(''), finishReason }, CONTEXT) as Record<string, unknown>;
    assert.equal(body.stop_reason, stopReason, finishReason);
    assert.deepEqual(body.content, []);
  }
});

test('a streamed answer names its model first, streams one text block, then a block per tool call', async () => {
  const events = await streamed(answerOf(['Check', 'ing.'], response('Checking.', [weatherCall, timeCall])));
  // Each event's name repeats the type its data holds, as the Anthropic SDK reads either.
  assert.ok(events.every(({ event, data }) => event === data.type));
  assert.deepEqual(events.map(({ data }) => data), [
    {
      type: 'message_start',
      message: {
        id: 'msg_abc', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [],
        stop_reason: null, stop_sequence: null, usage: NOTHING_COUNTED,
      },
    },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Check' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'ing.' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'content_block_start', index: 1, content_block: WEATHER_BLOCK },
    { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"city":"Paris"}' } },
    { type: 'content_block_stop', index: 1 },
    { type: 'content_block_start', index: 2, content_block: { ...WEATHER_BLOCK, id: 'toolu_2', name: 'time' } },
    { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{}' } },
    { type: 'content_block_stop', index: 2 },
    { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: WIRE_USAGE },
    { type: 'message_stop' },
  ]);
});

test('a streamed answer with no text opens no text block, so its first tool call is block 0', async () => {
  const uncounted = { ...response('', [weatherCall]), usage: undefined };
  const events = await streamed(answerOf([], uncounted));
  assert.deepEqual(events.map(({ event }) => event), [
    'message_start',
    'content_block_start', 'content_block_delta', 'content_block_stop',
    'message_delta', 'message_stop',
  ]);
  assert.deepEqual(events[1].data.content_block, WEATHER_BLOCK);
  assert.equal(events[1].data.index, 0);
  // An answer whose provider counted nothing still counts zero, since the SDKs refuse a delta without usage.
  assert.deepEqual(events[4].data.usage, NOTHING_COUNTED);
});

test('an error has Anthropic\'s shape and type for its status, and a stream reports it as an error event', () => {
  const types: [number, string][] = [
    [400, 'invalid_request_error'], [401, 'authentication_error'], [403, 'permission_error'],
    [404, 'not_found_error'], [429, 'rate_limit_error'], [502, 'api_error'],
  ];
  for (const [status, type] of types) {
    const error = new WalletRequestError('No account answers', status);
    assert.deepEqual(anthropicMessages.error(error), { type: 'error', error: { type, message: 'No account answers' } });
  }
  const error = new WalletRequestError('Too many questions', 429);
  assert.deepEqual(anthropicMessages.streamError?.(error), {
    event: 'error',
    data: { type: 'error', error: { type: 'rate_limit_error', message: 'Too many questions' } },
  });
});
