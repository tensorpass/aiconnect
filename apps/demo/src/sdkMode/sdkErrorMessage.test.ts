// The bookshop's SDK errors, including the two ways Google Gen AI reports a failure on a streaming request.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { APIError as AnthropicError } from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import { APIError as OpenAIError } from 'openai';
import { sdkErrorMessage } from './sdkErrorMessage.ts';

const FALLBACK = 'Try again later.';

test('a refusal before Google Gen AI opens the stream shows only the message in the response body', () => {
  const message = 'Your TensorPass plan is not active. Choose a plan in AI Wallet to keep using it.';
  const body = JSON.stringify({ error: { code: 402, message, status: 'INTERNAL' } });
  assert.equal(sdkErrorMessage(new Error(body), FALLBACK), message);
});

test('a failure in the stream shows the message without the status Google Gen AI adds', async () => {
  const message = 'Gemini could not answer this question. Try again, or choose another account in AI Wallet.';
  const body = JSON.stringify({ error: { code: 400, message, status: 'INVALID_ARGUMENT' } });
  const fetch = async () => new Response(`data: ${body}\n\n`, { headers: { 'content-type': 'text/event-stream' } });
  const client = new GoogleGenAI({ apiKey: 'aiwallet', httpOptions: { fetch } });
  const stream = await client.models.generateContentStream({ model: 'gemini-3-pro', contents: 'A calm book' });
  await assert.rejects(stream.next(), (error) => sdkErrorMessage(error, FALLBACK) === message);
});

test('the OpenAI and Anthropic SDKs give the message separately from the HTTP status', () => {
  const message = 'Choose another account.';
  const body = { error: { type: 'invalid_request_error', message } };
  for (const sdk of [OpenAIError, AnthropicError]) {
    const error = sdk.generate(400, body, undefined, new Headers());
    assert.equal(sdkErrorMessage(error, FALLBACK), message);
  }
});

test('plain errors and thrown strings keep their words, including braces and numbers', () => {
  const message = '400 pages is too many for {maxPages}.';
  assert.equal(sdkErrorMessage(new Error(message), FALLBACK), message);
  assert.equal(sdkErrorMessage(message, FALLBACK), message);
});

test('an unreadable body or a missing message uses the fallback', () => {
  for (const body of [
    '{"error":', 'got status: INTERNAL. {', '400 {"error":{}}', '{"error":{"message":1}}', '{"error":{"message":" "}}',
  ]) {
    assert.equal(sdkErrorMessage(new Error(body), FALLBACK), FALLBACK, body);
  }
  for (const reason of [null, {}, new Error('  ')]) {
    assert.equal(sdkErrorMessage(reason, FALLBACK), FALLBACK);
  }
});
