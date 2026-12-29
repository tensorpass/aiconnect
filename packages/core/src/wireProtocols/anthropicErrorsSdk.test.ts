// Errors written in Anthropic's wire format reach a site through the Anthropic SDK with their stable wallet code.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import { WalletRequestError } from '../walletProvider.ts';
import { scriptedWallet } from './scriptedWallet.testing.ts';

test('a wallet failure exposes its stable code through the Anthropic SDK', async () => {
  const failure = new WalletRequestError('No account credit', 429, undefined, 'account_no_credit');
  const wallet = scriptedWallet({ error: failure });
  const client = new Anthropic({ apiKey: 'aiwallet', fetch: wallet.fetch, maxRetries: 0 });
  await assert.rejects(
    client.messages.create({ model: 'x', max_tokens: 100, messages: [{ role: 'user', content: 'Hi' }] }),
    (error) => error instanceof Anthropic.RateLimitError && error.errorCode === 'account_no_credit',
  );
});
