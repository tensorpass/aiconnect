// A wallet's answer that the token limit cut or the provider's filter stopped after it wrote a tool call, read through
// AiConnect.fetch: the OpenAI, Anthropic and Google SDKs read the reason in their own protocol, with the text and no
// call to run, as they do for the same answer of a web account (sdkTokenLimit.test.ts, sdkFilteredAnswer.test.ts).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import type { FinishReason, ToolCall } from '../types.ts';
import { scriptedWallet } from './scriptedWallet.testing.ts';
import type { Reply } from './scriptedWallet.testing.ts';

const ORDER_SCHEMA = { type: 'object', properties: { order: { type: 'string' } } } as const;
const cancelCall: ToolCall = { id: 'call_1', name: 'cancel_order', arguments: { order: 'A-1' } };
const SAID = 'Let me cancel it.';

// The model said a sentence and wrote a call, and the answer ended with `finishReason`.
function callReply(finishReason: FinishReason): Reply {
  const message = { role: 'assistant' as const, content: SAID, toolCalls: [cancelCall] };
  return { texts: [SAID], response: { message, finishReason, model: 'm' } };
}

// What each protocol names the two reasons.
const CUTS = [
  {
    finishReason: 'length',
    chat: 'length', responses: 'max_output_tokens', anthropic: 'max_tokens', gemini: 'MAX_TOKENS',
  },
  {
    finishReason: 'contentFilter',
    chat: 'content_filter', responses: 'content_filter', anthropic: 'refusal', gemini: 'SAFETY',
  },
] as const;

for (const cut of CUTS) {
  const wallet = () => scriptedWallet(callReply(cut.finishReason));

  test(`the OpenAI SDK reads no call in a wallet's answer that ended with ${cut.finishReason}, whole and streamed`,
    async () => {
      const completion = await new OpenAI({ apiKey: 'aiwallet', fetch: wallet().fetch }).chat.completions.create({
        model: 'x', messages: [{ role: 'user', content: 'Cancel my order' }],
        tools: [{ type: 'function', function: { name: 'cancel_order', parameters: ORDER_SCHEMA } }],
      });
      assert.equal(completion.choices[0].finish_reason, cut.chat);
      assert.equal(completion.choices[0].message.content, SAID);
      assert.equal(completion.choices[0].message.tool_calls, undefined);

      const stream = await new OpenAI({ apiKey: 'aiwallet', fetch: wallet().fetch }).chat.completions.create({
        model: 'x', stream: true, messages: [{ role: 'user', content: 'Cancel my order' }],
        tools: [{ type: 'function', function: { name: 'cancel_order', parameters: ORDER_SCHEMA } }],
      });
      const reasons: unknown[] = [];
      let calls = 0;
      for await (const chunk of stream) {
        calls += chunk.choices[0]?.delta.tool_calls?.length ?? 0;
        reasons.push(...(chunk.choices[0]?.finish_reason ? [chunk.choices[0].finish_reason] : []));
      }
      assert.deepEqual(reasons, [cut.chat]);
      assert.equal(calls, 0);

      const response = await new OpenAI({ apiKey: 'aiwallet', fetch: wallet().fetch }).responses.create({
        model: 'x', input: 'Cancel my order',
        tools: [{ type: 'function', name: 'cancel_order', parameters: ORDER_SCHEMA, strict: false }],
      });
      assert.equal(response.status, 'incomplete');
      assert.equal(response.incomplete_details?.reason, cut.responses);
      assert.equal(response.output_text, SAID);
      assert.deepEqual(response.output.map((item) => item.type), ['message']);
    });

  test(`the Anthropic SDK reads no call in a wallet's answer that ended with ${cut.finishReason}, whole and streamed`,
    async () => {
      for (const stream of [false, true]) {
        const client = new Anthropic({ apiKey: 'aiwallet', fetch: wallet().fetch });
        const request = {
          model: 'x', max_tokens: 64, messages: [{ role: 'user' as const, content: 'Cancel my order' }],
          tools: [{ name: 'cancel_order', input_schema: ORDER_SCHEMA }],
        };
        const message = stream
          ? await client.messages.stream(request).finalMessage() : await client.messages.create(request);
        assert.equal(message.stop_reason, cut.anthropic, `stream: ${stream}`);
        assert.deepEqual(message.content.map((block) => block.type), ['text'], `stream: ${stream}`);
      }
    });

  test(`Google Gen AI reads no call in a wallet's answer that ended with ${cut.finishReason}`, async () => {
    const client = new GoogleGenAI({ apiKey: 'aiwallet', httpOptions: { fetch: wallet().fetch } });
    const result = await client.models.generateContent({
      model: 'x', contents: 'Cancel my order',
      config: { tools: [{ functionDeclarations: [{ name: 'cancel_order', parametersJsonSchema: ORDER_SCHEMA }] }] },
    });
    assert.equal(result.candidates?.[0].finishReason, cut.gemini);
    assert.equal(result.text, SAID);
    assert.equal(result.functionCalls, undefined);
  });
}

test('a wallet\'s answer that ended to call its tools still hands the call to the SDK', async () => {
  const { fetch } = scriptedWallet(callReply('toolCalls'));
  const completion = await new OpenAI({ apiKey: 'aiwallet', fetch }).chat.completions.create({
    model: 'x', messages: [{ role: 'user', content: 'Cancel my order' }],
    tools: [{ type: 'function', function: { name: 'cancel_order', parameters: ORDER_SCHEMA } }],
  });
  assert.equal(completion.choices[0].finish_reason, 'tool_calls');
  assert.deepEqual(completion.choices[0].message.tool_calls?.map((call) => call.function.name), ['cancel_order']);
});
