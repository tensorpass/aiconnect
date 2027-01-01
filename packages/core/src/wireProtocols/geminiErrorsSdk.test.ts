// Errors written in Google's wire format reach a site through Google's Gen AI SDK with their stable wallet code.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError, GoogleGenAI } from '@google/genai';
import { WalletRequestError } from '../walletProvider.ts';
import { scriptedWallet, type Reply } from './scriptedWallet.testing.ts';

const REQUEST = { model: 'x', contents: 'Hi' };
const NO_CREDIT = new WalletRequestError('No account credit', 429, undefined, 'account_no_credit');

function clientOf(reply: Reply) {
  return new GoogleGenAI({ apiKey: 'aiwallet', httpOptions: { fetch: scriptedWallet(reply).fetch } });
}

async function readStream(client: GoogleGenAI) {
  const texts: (string | undefined)[] = [];
  for await (const chunk of await client.models.generateContentStream(REQUEST)) {
    texts.push(chunk.text);
  }
  return texts;
}

// The SDK's message holds the error's JSON, which a failure once the stream began puts after its status.
async function errorOf(call: Promise<unknown>) {
  const error = await call.then(() => undefined, (reason: unknown) => reason);
  assert.ok(error instanceof ApiError);
  return JSON.parse(error.message.slice(error.message.indexOf('{'))).error;
}

test('a wallet failure exposes its stable code through Google\'s Gen AI SDK', async () => {
  const errors = [
    await errorOf(clientOf({ error: NO_CREDIT }).models.generateContent(REQUEST)),
    await errorOf(readStream(clientOf({ texts: ['Two'], failure: NO_CREDIT }))),
  ];
  for (const { code, status, details } of errors) {
    assert.deepEqual({ code, status }, { code: 429, status: 'RESOURCE_EXHAUSTED' });
    assert.equal(details?.[0].reason, 'account_no_credit');
  }
});

test('a wallet failure with no code keeps the shape it had', async () => {
  const error = new WalletRequestError('Not this way', 400);
  assert.deepEqual(await errorOf(clientOf({ error }).models.generateContent(REQUEST)), {
    code: 400, message: 'Not this way', status: 'INVALID_ARGUMENT',
  });
});
