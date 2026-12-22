// Unit tests for AccountContinuityTracker (#624): initial states, uninterrupted sessions,
// WalletLink continuity handles, web credential transitions, disconnects, and privacy invariants.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AccountContinuityTracker } from './accountContinuity.ts';
import type { WebAccountObservation } from './accountContinuity.ts';
import type { ConnectedState, ConnectionState } from './connectionState.ts';
import type { ProviderSession } from './types.ts';

const makeSession = (): ProviderSession => ({
  providerId: 'aiwallet',
  model: 'm',
  chat: async () => {
    throw new Error('not called');
  },
});

const walletConnected = (session: ProviderSession, otherSource?: 'openrouter'): ConnectedState => ({
  status: 'connected',
  providerName: 'Claude',
  model: 'claude-test',
  session,
  ...(otherSource ? { otherSource } : {}),
});

const webConnected = (
  account: 'openrouter' | 'tensorpass',
  session: ProviderSession,
  otherSource?: 'wallet',
): ConnectedState => ({
  status: 'connected',
  providerName: account === 'openrouter' ? 'OpenRouter' : 'TensorPass',
  model: 'm',
  session,
  account,
  ...(otherSource ? { otherSource } : {}),
});

test('initial connected state is unknown for both wallet and web accounts', () => {
  const walletTracker = new AccountContinuityTracker();
  const s1 = makeSession();
  walletTracker.rememberWalletLink(s1, 'c1');
  const firstWallet = walletTracker.annotate(walletConnected(s1), null) as ConnectedState;
  assert.equal(firstWallet.accountContinuity, 'unknown');
  assert.equal('continuityId' in firstWallet, false);

  const webTracker = new AccountContinuityTracker();
  const firstWeb = webTracker.annotate(
    webConnected('openrouter', makeSession()),
    { account: 'openrouter', token: 'or:1', known: true },
  ) as ConnectedState;
  assert.equal(firstWeb.accountContinuity, 'unknown');
});

test('matching provider and model without continuityId yields unknown on replacement sessions', () => {
  const tracker = new AccountContinuityTracker();
  const first = tracker.annotate(walletConnected(makeSession()), null) as ConnectedState;
  const second = tracker.annotate(walletConnected(makeSession()), null) as ConnectedState;
  assert.equal(first.accountContinuity, 'unknown');
  assert.equal(second.accountContinuity, 'unknown');
});

test('unchanged wallet session wrapper yields same across background updates', () => {
  const tracker = new AccountContinuityTracker();
  const session = makeSession();
  tracker.annotate(walletConnected(session), null);
  const next = tracker.annotate(walletConnected(session, 'openrouter'), null) as ConnectedState;
  assert.equal(next.accountContinuity, 'same');
});

test('WalletLink continuityId distinguishes same, different, and invalid or omitted handles', () => {
  const tracker = new AccountContinuityTracker();
  const s1 = makeSession();
  tracker.rememberWalletLink(s1, 'handle-a');
  assert.equal((tracker.annotate(walletConnected(s1), null) as ConnectedState).accountContinuity, 'unknown');

  const s2 = makeSession();
  tracker.rememberWalletLink(s2, 'handle-a');
  assert.equal((tracker.annotate(walletConnected(s2), null) as ConnectedState).accountContinuity, 'same');

  const s3 = makeSession();
  tracker.rememberWalletLink(s3, 'handle-b');
  assert.equal((tracker.annotate(walletConnected(s3), null) as ConnectedState).accountContinuity, 'different');

  const s4 = makeSession();
  tracker.rememberWalletLink(s4, '');
  assert.equal((tracker.annotate(walletConnected(s4), null) as ConnectedState).accountContinuity, 'unknown');

  const s5 = makeSession();
  tracker.rememberWalletLink(s5, 'handle-b');
  assert.equal((tracker.annotate(walletConnected(s5), null) as ConnectedState).accountContinuity, 'unknown');
});

test('breaking states reset continuity while signingIn preserves it on cancellation', () => {
  const tracker = new AccountContinuityTracker();
  const s1 = makeSession();
  tracker.rememberWalletLink(s1, 'handle-a');
  tracker.annotate(walletConnected(s1), null);

  // Cancelled sign-in while wallet stayed connected returns to the same session.
  tracker.annotate({ status: 'signingIn', account: 'openrouter' }, null);
  assert.equal((tracker.annotate(walletConnected(s1), null) as ConnectedState).accountContinuity, 'same');

  for (const status of ['disconnected', 'noWallet', 'checking', 'connecting'] as const) {
    const sKeep = makeSession();
    tracker.rememberWalletLink(sKeep, 'handle-a');
    tracker.annotate(walletConnected(sKeep), null);
    tracker.annotate({ status }, null);
    const sAfter = makeSession();
    tracker.rememberWalletLink(sAfter, 'handle-a');
    const annotated = tracker.annotate(walletConnected(sAfter), null) as ConnectedState;
    assert.equal(annotated.accountContinuity, 'unknown', `reset expected after ${status}`);
  }

  const sBeforeErr = makeSession();
  tracker.rememberWalletLink(sBeforeErr, 'handle-a');
  tracker.annotate(walletConnected(sBeforeErr), null);
  tracker.annotate({ status: 'error', message: 'boom' }, null);
  const sAfterErr = makeSession();
  tracker.rememberWalletLink(sAfterErr, 'handle-a');
  assert.equal((tracker.annotate(walletConnected(sAfterErr), null) as ConnectedState).accountContinuity, 'unknown');
});

test('switching between wallet and web accounts or between web accounts yields different', () => {
  const tracker = new AccountContinuityTracker();
  const orObs: WebAccountObservation = { account: 'openrouter', token: 'or:1', known: true };
  const tpObs: WebAccountObservation = { account: 'tensorpass', token: 'tp:1', known: false };

  tracker.annotate(walletConnected(makeSession()), null);
  assert.equal(
    (tracker.annotate(webConnected('openrouter', makeSession(), 'wallet'), orObs) as ConnectedState).accountContinuity,
    'different',
  );
  assert.equal(
    (tracker.annotate(webConnected('tensorpass', makeSession(), 'wallet'), tpObs) as ConnectedState).accountContinuity,
    'different',
  );
  assert.equal(
    (tracker.annotate(walletConnected(makeSession(), 'openrouter'), tpObs) as ConnectedState).accountContinuity,
    'different',
  );
});

test('web token comparison handles confirmed OpenRouter changes and unconfirmed TensorPass changes', () => {
  const tracker = new AccountContinuityTracker();
  const session = makeSession();

  tracker.annotate(webConnected('openrouter', session), { account: 'openrouter', token: 'or:1', known: true });
  assert.equal(
    (tracker.annotate(webConnected('openrouter', session), { account: 'openrouter', token: 'or:1', known: true }) as
      ConnectedState).accountContinuity,
    'same',
  );
  assert.equal(
    (tracker.annotate(webConnected('openrouter', session), { account: 'openrouter', token: 'or:2', known: true }) as
      ConnectedState).accountContinuity,
    'different',
  );

  tracker.annotate({ status: 'noWallet' } satisfies ConnectionState, null);
  tracker.annotate(webConnected('tensorpass', session), { account: 'tensorpass', token: 'tp:1', known: true });
  assert.equal(
    (tracker.annotate(webConnected('tensorpass', session), { account: 'tensorpass', token: 'tp:2', known: false }) as
      ConnectedState).accountContinuity,
    'unknown',
  );
  assert.equal(
    (tracker.annotate(webConnected('tensorpass', session), { account: 'tensorpass', token: 'tp:2', known: false }) as
      ConnectedState).accountContinuity,
    'same',
  );
});
