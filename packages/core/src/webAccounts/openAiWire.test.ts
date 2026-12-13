// The OpenAI chat completions wire on its own: the request body a web account sends, and the answer rebuilt from
// its streamed chunks. openAiCompatibleSession.test.ts covers the same code through a whole session; these tests
// pin each mapping of the wire, so a change to one reads as the field it moved.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatRequest, JsonSchema, ToolDefinition } from '../types.ts';
import { AnswerAssembly, requestBody } from './openAiWire.ts';
import type { Chunk } from './openAiWire.ts';

// The body as the provider receives it: the JSON encoding drops the fields left undefined.
function sent(request: ChatRequest): Record<string, unknown> {
  return JSON.parse(JSON.stringify(requestBody('vendor/model', request)));
}

function assembled(chunks: Chunk[]): AnswerAssembly {
  const answer = new AnswerAssembly('vendor/model');
  for (const chunk of chunks) {
    answer.add(chunk);
  }
  return answer;
}

// One delta of a tool call, in the shape the wire reads it.
interface CallDelta {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: string };
}

// A chunk that carries one delta of a tool call.
function callDelta(delta: CallDelta): Chunk {
  return { choices: [{ delta: { tool_calls: [delta] } }] };
}

const SEARCH: ToolDefinition = {
  name: 'search',
  description: 'Searches the catalogue',
  inputSchema: { type: 'object', properties: { q: { type: 'string' } } },
};

const BOOK_SCHEMA: JsonSchema = { type: 'object', properties: { title: { type: 'string' } } };

test('the body streams with usage, and writes text, image and file parts as OpenAI reads them', () => {
  const body = sent({
    messages: [
      { role: 'system', content: 'Answer briefly.' },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'What is on this cover?' },
          { type: 'image', url: 'data:image/webp;base64,AAAA' },
          { type: 'file', url: 'data:application/pdf;base64,BBBB', name: 'catalogue.pdf' },
        ],
      },
    ],
  });

  assert.equal(body.model, 'vendor/model');
  assert.equal(body.stream, true);
  assert.deepEqual(body.stream_options, { include_usage: true });
  assert.deepEqual(body.messages, [
    { role: 'system', content: 'Answer briefly.' },
    {
      role: 'user',
      content: [
        { type: 'text', text: 'What is on this cover?' },
        { type: 'image_url', image_url: { url: 'data:image/webp;base64,AAAA' } },
        { type: 'file', file: { filename: 'catalogue.pdf', file_data: 'data:application/pdf;base64,BBBB' } },
      ],
    },
  ]);
});

test('an assistant turn that calls tools sends its arguments as a JSON string, and no text as null', () => {
  const body = sent({
    messages: [
      { role: 'user', content: 'Find Piranesi.' },
      { role: 'assistant', content: '', toolCalls: [{ id: 'call_a', name: 'search', arguments: { q: 'Piranesi' } }] },
      { role: 'tool', toolCallId: 'call_a', name: 'search', content: '1 result' },
      {
        role: 'assistant',
        content: 'Checking the stock.',
        toolCalls: [{ id: 'call_b', name: 'stock', arguments: {} }],
      },
    ],
  });

  const messages = body.messages as Record<string, unknown>[];
  assert.deepEqual(messages[1], {
    role: 'assistant',
    content: null,
    tool_calls: [{ id: 'call_a', type: 'function', function: { name: 'search', arguments: '{"q":"Piranesi"}' } }],
  });
  assert.deepEqual(messages[2], { role: 'tool', tool_call_id: 'call_a', content: '1 result' });
  assert.equal(messages[3].content, 'Checking the stock.');
  assert.deepEqual(messages[3].tool_calls, [
    { id: 'call_b', type: 'function', function: { name: 'stock', arguments: '{}' } },
  ]);
});

test('a forced tool is written as a function choice, and a mode by its name passes as it is', () => {
  const forced = sent({ messages: [], tools: [SEARCH], options: { toolChoice: { name: 'search' } } });
  const required = sent({ messages: [], tools: [SEARCH], options: { toolChoice: 'required' } });

  assert.deepEqual(forced.tool_choice, { type: 'function', function: { name: 'search' } });
  assert.equal(required.tool_choice, 'required');
});

test('a JSON answer without a schema asks for a JSON object, and a schema without a name is named answer', () => {
  const object = sent({ messages: [], options: { responseFormat: { type: 'json' } } });
  const unnamed = sent({ messages: [], options: { responseFormat: { type: 'json', schema: BOOK_SCHEMA } } });
  const named = sent({
    messages: [],
    options: { responseFormat: { type: 'json', schema: BOOK_SCHEMA, name: 'book', strict: true } },
  });

  assert.deepEqual(object.response_format, { type: 'json_object' });
  assert.deepEqual(unnamed.response_format, {
    type: 'json_schema',
    json_schema: { name: 'answer', schema: BOOK_SCHEMA },
  });
  assert.deepEqual(named.response_format, {
    type: 'json_schema',
    json_schema: { name: 'book', schema: BOOK_SCHEMA, strict: true },
  });
});

test('the tools, the sampling settings and the stop words reach the body under OpenAI\'s names', () => {
  const body = sent({
    messages: [],
    tools: [SEARCH],
    options: { maxTokens: 400, temperature: 0.2, topP: 0.9, stop: ['END'], parallelToolCalls: false },
  });

  assert.deepEqual(body.tools, [
    {
      type: 'function',
      function: { name: 'search', description: 'Searches the catalogue', parameters: SEARCH.inputSchema },
    },
  ]);
  assert.equal(body.max_tokens, 400);
  assert.equal(body.temperature, 0.2);
  assert.equal(body.top_p, 0.9);
  assert.deepEqual(body.stop, ['END']);
  assert.equal(body.parallel_tool_calls, false);
});

test('an empty list of tools or of stop words is left out, and parallel_tool_calls with it', () => {
  const body = sent({ messages: [], tools: [], options: { stop: [], parallelToolCalls: false } });

  assert.equal('tools' in body, false);
  assert.equal('stop' in body, false);
  assert.equal('parallel_tool_calls' in body, false);
  assert.equal('response_format' in body, false);
});

test('the answer gathers its text, and takes the model and the usage from the chunks that carry them', () => {
  const answer = new AnswerAssembly('vendor/model');

  assert.equal(answer.add({ model: 'vendor/model-a', choices: [{ delta: { content: 'Read ' } }] }), 'Read ');
  assert.equal(answer.add({ choices: [{ delta: { content: 'Piranesi.' }, finish_reason: 'stop' }] }), 'Piranesi.');
  assert.equal(answer.add({
    choices: [],
    usage: { prompt_tokens: 12, completion_tokens: 3, prompt_tokens_details: { cached_tokens: 2 } },
  }), '');

  assert.deepEqual(answer.response(), {
    message: { role: 'assistant', content: 'Read Piranesi.' },
    finishReason: 'stop',
    model: 'vendor/model-a',
    usage: { inputTokens: 12, outputTokens: 3, cachedInputTokens: 2 },
  });
});

test('an answer without usage has none, and a count the provider leaves out reads as zero', () => {
  const without = assembled([{ choices: [{ delta: { content: 'Hi' }, finish_reason: 'stop' }] }]);
  const partial = assembled([
    { choices: [{ delta: { content: 'Hi' }, finish_reason: 'stop' }], usage: { prompt_tokens: 5 } },
  ]);

  assert.equal(without.response().usage, undefined);
  assert.deepEqual(partial.response().usage, { inputTokens: 5, outputTokens: 0, cachedInputTokens: 0 });
});

test('each finish reason maps to the chat format\'s, and one the wire does not know reads as stop', () => {
  const cases: [string, string][] = [
    ['stop', 'stop'],
    ['length', 'length'],
    ['content_filter', 'contentFilter'],
    ['a_reason_from_a_new_provider', 'stop'],
  ];
  for (const [wire, expected] of cases) {
    const answer = assembled([{ choices: [{ delta: { content: 'Hi' }, finish_reason: wire }] }]);
    assert.equal(answer.response().finishReason, expected, wire);
  }
});

test('a finish reason is known only once a chunk names it, and a null one does not count', () => {
  const answer = new AnswerAssembly('vendor/model');

  answer.add({ choices: [{ delta: { content: 'Hi' }, finish_reason: null }] });
  assert.equal(answer.hasFinishReason(), false);
  answer.add({ choices: [{ delta: {}, finish_reason: 'stop' }] });
  assert.equal(answer.hasFinishReason(), true);
});

test('two calls whose deltas interleave by index are rebuilt apart, in the order they started', () => {
  const answer = assembled([
    callDelta({ index: 0, id: 'call_a', function: { name: 'search', arguments: '{"q":' } }),
    callDelta({ index: 1, id: 'call_b', function: { name: 'stock', arguments: '{"id":' } }),
    callDelta({ index: 0, function: { arguments: '"Piranesi"}' } }),
    callDelta({ index: 1, function: { arguments: '7}' } }),
    { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
  ]);

  const { message, finishReason } = answer.response();
  assert.equal(finishReason, 'toolCalls');
  assert.equal(message.content, '');
  assert.deepEqual(message.toolCalls, [
    { id: 'call_a', name: 'search', arguments: { q: 'Piranesi' } },
    { id: 'call_b', name: 'stock', arguments: { id: 7 } },
  ]);
});

test('a call sent without an id takes one from its position, and its finish reason is a tool call', () => {
  const answer = assembled([
    callDelta({ index: 0, function: { name: 'search', arguments: '{}' } }),
    { choices: [{ delta: {}, finish_reason: 'function_call' }] },
  ]);

  const { message, finishReason } = answer.response();
  assert.equal(finishReason, 'toolCalls');
  assert.deepEqual(message.toolCalls, [{ id: 'call_0', name: 'search', arguments: {} }]);
});
