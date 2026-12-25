// Classification of MCP request failures (neverAnswered.ts): network drops, truncated JSON and 5xx responses
// without a JSON-RPC 2.0 error leave a call's outcome unknown (`answerLost`), while a 5xx carrying a JSON-RPC 2.0
// error still counts as `neverAnswered` for task retries but is an explicit server refusal the model reads.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SdkErrorCode, SdkHttpError } from '@modelcontextprotocol/client';
import { answerLost, neverAnswered } from './neverAnswered.ts';

const httpError = (status: number, text?: unknown): SdkHttpError =>
  new SdkHttpError(SdkErrorCode.ClientHttpUnexpectedContent, `HTTP ${status}`, {
    status,
    ...(text === undefined ? {} : { text }),
  });

test('network and truncated-body errors count as both neverAnswered and answerLost', () => {
  const errors = [
    new TypeError('Failed to fetch'),
    new SyntaxError('Unexpected end of JSON input'),
  ];
  for (const error of errors) {
    assert.equal(neverAnswered(error), true);
    assert.equal(answerLost(error), true);
  }
});

test('5xx HTTP errors without a JSON-RPC error body count as both neverAnswered and answerLost', () => {
  const cases = [
    httpError(500),
    httpError(502, ''),
    httpError(503, 'Service Unavailable'),
    httpError(504, '<html><body>Gateway Timeout</body></html>'),
  ];
  for (const error of cases) {
    assert.equal(neverAnswered(error), true, `neverAnswered for HTTP ${error.status}`);
    assert.equal(answerLost(error), true, `answerLost for HTTP ${error.status}`);
  }
});

test('5xx HTTP errors with a valid JSON-RPC 2.0 error are neverAnswered but not answerLost', () => {
  const bodies = [
    JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Out of stock' } }),
    JSON.stringify({ jsonrpc: '2.0', id: 'call-1', error: { code: -32603, message: 'Order limit reached' } }),
    JSON.stringify({ jsonrpc: '2.0', id: 7, error: { code: -32001, message: 'Rejected' } }),
  ];
  for (const body of bodies) {
    const error = httpError(500, body);
    assert.equal(neverAnswered(error), true);
    assert.equal(answerLost(error), false);
  }
});

test('5xx HTTP errors with malformed or non-JSON-RPC-2.0 JSON bodies stay answerLost', () => {
  const bodies = [
    JSON.stringify({ jsonrpc: '1.0', id: null, error: { code: -32000, message: 'Old version' } }),
    JSON.stringify({ jsonrpc: '2.0', id: null, error: null }),
    JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32000 } }),
    JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 42 } }),
    'null',
    '{"jsonrpc":"2.0","error":{"message":"cut off',
  ];
  for (const body of bodies) {
    const error = httpError(503, body);
    assert.equal(neverAnswered(error), true, `neverAnswered for body ${body}`);
    assert.equal(answerLost(error), true, `answerLost for body ${body}`);
  }
});

test('4xx HTTP errors and an undefined HTTP status are neither neverAnswered nor answerLost', () => {
  const cases = [
    httpError(400, 'Bad Request'),
    httpError(404, 'Not Found'),
    httpError(429, 'Too Many Requests'),
    httpError(499, 'Client Closed Request'),
    new SdkHttpError(SdkErrorCode.ClientHttpUnexpectedContent, 'No status', {
      status: undefined as unknown as number,
    }),
  ];
  for (const error of cases) {
    assert.equal(neverAnswered(error), false, `neverAnswered for HTTP ${error.status}`);
    assert.equal(answerLost(error), false, `answerLost for HTTP ${error.status}`);
  }
});

test('other Error subclasses and non-error values are neither neverAnswered nor answerLost', () => {
  const values: unknown[] = [
    new Error('boom'),
    new RangeError('bad value'),
    new DOMException('aborted', 'AbortError'),
    null,
    undefined,
    'network error',
    { status: 500 },
  ];
  for (const value of values) {
    assert.equal(neverAnswered(value), false);
    assert.equal(answerLost(value), false);
  }
});
