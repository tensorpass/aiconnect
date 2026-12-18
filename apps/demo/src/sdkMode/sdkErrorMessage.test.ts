// Extracts clean error messages from the errors each AI SDK throws in SDK mode, without leaking raw JSON
// payloads or HTTP status prefixes into the demo's chat view.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sdkErrorMessage } from './sdkErrorMessage.ts';

const INACTIVE_PLAN = 'Your TensorPass plan is not active. Choose a plan in AI Wallet to keep using it.';
const GEMINI_REFUSED = 'Gemini could not answer this question. Try again, or choose another account in AI Wallet.';

test('extracts the message from Google Gen AI raw JSON Error.message payloads', () => {
  const planError = new Error(JSON.stringify({
    error: { code: 402, message: INACTIVE_PLAN, status: 'INTERNAL' },
  }));
  assert.equal(sdkErrorMessage(planError), INACTIVE_PLAN);

  const toolError = new Error(JSON.stringify({
    error: { code: 400, message: GEMINI_REFUSED, status: 'INVALID_ARGUMENT' },
  }));
  assert.equal(sdkErrorMessage(toolError), GEMINI_REFUSED);
});

test('extracts the message from Anthropic structured errors and status-prefixed JSON strings', () => {
  const body = { type: 'error', error: { type: 'billing_error', message: INACTIVE_PLAN } };
  const structured = Object.assign(new Error(`402 ${JSON.stringify(body)}`), { status: 402, error: body });
  assert.equal(sdkErrorMessage(structured), INACTIVE_PLAN);

  // Even without the structured `.error` object, the status-prefixed JSON string is parsed cleanly.
  const prefixedOnly = new Error(`402 ${JSON.stringify(body)}`);
  assert.equal(sdkErrorMessage(prefixedOnly), INACTIVE_PLAN);
});

test('extracts the message from OpenAI and LangChain structured error payloads', () => {
  const payload = { message: INACTIVE_PLAN, type: 'api_error', param: null, code: 'plan_inactive' };
  const openAiError = Object.assign(new Error(`402 ${INACTIVE_PLAN}`), {
    status: 402,
    code: 'plan_inactive',
    error: payload,
  });
  assert.equal(sdkErrorMessage(openAiError), INACTIVE_PLAN);
});

test('extracts the message from Vercel AI SDK errors carrying data.error.message', () => {
  const vercelError = Object.assign(new Error('The request failed before the provider named why.'), {
    statusCode: 402,
    data: { error: { message: INACTIVE_PLAN, type: 'api_error', param: null, code: 'plan_inactive' } },
  });
  assert.equal(sdkErrorMessage(vercelError), INACTIVE_PLAN);
});

test('extracts the message when text before the JSON is not a status code', () => {
  const overloaded = 'Gemini answered 503: the model is overloaded';
  const body = { error: { code: 503, message: overloaded, status: 'UNAVAILABLE' } };
  const midStream = new Error(`got status: UNAVAILABLE. ${JSON.stringify(body)}`);
  assert.equal(sdkErrorMessage(midStream), overloaded);
  assert.equal(sdkErrorMessage(new Error('got status: UNAVAILABLE. {not valid json')),
    'got status: UNAVAILABLE. {not valid json');
});

test('coerces plain non-Error throws to strings unchanged', () => {
  assert.equal(sdkErrorMessage('Connection lost'), 'Connection lost');
  assert.equal(sdkErrorMessage(503), '503');
});

test('returns unrecognized Error messages unchanged', () => {
  assert.equal(sdkErrorMessage(new Error('Failed to fetch')), 'Failed to fetch');
  assert.equal(sdkErrorMessage(new Error('402 {not valid json')), '402 {not valid json');
  assert.equal(sdkErrorMessage(new Error('402 {"error":{}}')), '402 {"error":{}}');
});
