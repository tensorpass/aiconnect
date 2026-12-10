// Unit tests of the Anthropic Messages protocol on its own: the tool choices the wallet refuses and the errors in
// Anthropic's shape. The SDKs that speak the protocol are tested through the fetch in sdkCompatibility.test.ts.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WalletRequestError } from '../walletProvider.ts';
import { anthropicMessages } from './anthropicMessages.ts';

const URL_MESSAGES = new URL('https://api.anthropic.com/v1/messages');
const QUESTION = [{ role: 'user', content: 'Weather in Paris?' }];

function read(body: Record<string, unknown>) {
  return anthropicMessages.read(body, URL_MESSAGES);
}

test('a tool choice Anthropic would refuse is refused with a 400, where it read as no choice', () => {
  const refused: [Record<string, unknown>, string][] = [
    [{ type: 'tool' }, 'a tool choice of type tool without a name'],
    [{ type: 'tool', name: '' }, 'a tool choice of type tool without a name'],
    [{ type: 'function', name: 'weather' }, 'a function tool choice'],
    [{ type: 'constructor' }, 'a constructor tool choice'],
  ];
  for (const [toolChoice, what] of refused) {
    const refusal = { name: 'WalletRequestError', status: 400, message: `AI Wallet does not take ${what}` };
    assert.throws(() => read({ messages: QUESTION, tool_choice: toolChoice }), refusal, JSON.stringify(toolChoice));
  }
});

test('an error has Anthropic\'s shape and type for its status, and a stream reports it as an error event', () => {
  const types: [number, string][] = [
    [400, 'invalid_request_error'], [401, 'authentication_error'], [402, 'billing_error'], [403, 'permission_error'],
    [404, 'not_found_error'], [409, 'conflict_error'], [413, 'request_too_large'], [429, 'rate_limit_error'],
    [500, 'api_error'], [502, 'api_error'], [504, 'timeout_error'], [529, 'overloaded_error'],
  ];
  for (const [status, type] of types) {
    const error = new WalletRequestError('No account answers', status);
    assert.deepEqual(anthropicMessages.error(error), { type: 'error', error: { type, message: 'No account answers' } });
  }
  const error = new WalletRequestError('Overloaded', 529);
  assert.deepEqual(anthropicMessages.streamError?.(error), {
    event: 'error',
    data: { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } },
  });
});
