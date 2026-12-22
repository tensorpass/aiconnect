// The Spanish visitor copy across the connect window, modules, approval cards, web accounts, launcher,
// failures and dictation language mapping.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WALLET_FAILURE_CODES, WalletRequestError } from '@tensorpass/aiconnect';
import { builtInApprovalMessages } from './approvalMessages.ts';
import { builtInFailureMessages, failureText } from './failures/failureMessages.ts';
import { builtInLauncherMessages } from './launcher.ts';
import { builtInMessages, builtInModuleMessages, refusalStep } from './messages.ts';
import { dictationLanguage } from './modules/parts/dictation/dictationLanguage.ts';
import { builtInWebMessages, withAccount } from './webAccountMessages.ts';

test('Spanish is registered across every visitor message catalog with left-to-right direction', () => {
  assert.equal(builtInMessages.es.dir, 'ltr');
  assert.equal(builtInLauncherMessages.es.dir, 'ltr');
  assert.equal(builtInModuleMessages.es.dir, 'ltr');
  assert.ok(builtInMessages.es.aboutPoints.length === builtInMessages.en.aboutPoints.length);
  assert.deepEqual(Object.keys(builtInMessages.es).sort(), Object.keys(builtInMessages.en).sort());
  assert.deepEqual(Object.keys(builtInApprovalMessages.es).sort(), Object.keys(builtInApprovalMessages.en).sort());
  assert.deepEqual(Object.keys(builtInModuleMessages.es).sort(), Object.keys(builtInModuleMessages.en).sort());
  assert.deepEqual(Object.keys(builtInWebMessages.es).sort(), Object.keys(builtInWebMessages.en).sort());
  assert.deepEqual(Object.keys(builtInLauncherMessages.es).sort(), Object.keys(builtInLauncherMessages.en).sort());
});

test('Spanish strings preserve all required placeholders and avoid untranslated English defaults', () => {
  assert.equal(withAccount(builtInWebMessages.es.signInWith, 'OpenRouter'), 'Iniciar sesión con OpenRouter');
  assert.equal(builtInModuleMessages.es.attachRefusedCount.replaceAll('{count}', '1'),
    'Demasiados archivos para adjuntar. Límite por pregunta: 1.');
  assert.match(builtInModuleMessages.es.signOutOf, /\{account\}/);
  assert.match(builtInModuleMessages.es.attachRefusedSize, /\{size\}/);
  assert.match(builtInModuleMessages.es.attachUnreadable, /\{name\}/);
  assert.match(builtInModuleMessages.es.attachmentRemove, /\{name\}/);
  assert.match(builtInModuleMessages.es.imageUnread, /\{account\}/);
  assert.match(builtInModuleMessages.es.unreadPages, /\{account\}.*\{count\}/);
  assert.match(builtInModuleMessages.es.imageOf, /\{index\}.*\{count\}/);
  assert.match(builtInApprovalMessages.es.cosignWaiting, /\{name\}/);
  assert.match(builtInApprovalMessages.es.cosignApproved, /\{name\}/);
  assert.match(builtInApprovalMessages.es.cosignRefused, /\{name\}/);
  assert.match(builtInWebMessages.es.plan.choose, /\{plan\}/);
  assert.match(builtInWebMessages.es.plan.perMonth, /\{price\}/);
  assert.match(builtInWebMessages.es.free.left, /\{count\}/);
});

test('Spanish failures and refusals substitute wallet and account names cleanly', () => {
  const esFailures = builtInFailureMessages.es;
  for (const code of WALLET_FAILURE_CODES) {
    assert.ok(esFailures.codes[code], code);
  }
  const locked = failureText(new WalletRequestError('locked', 403, undefined, 'wallet_locked'), {
    account: 'Claude', host: 'extension', messages: esFailures,
  });
  assert.equal(locked, 'AI Wallet está bloqueado. Desbloquéelo e inténtelo de nuevo.');
  const localApproval = failureText(new WalletRequestError('approval', 403, undefined, 'approval_needed'), {
    account: 'Claude', host: 'local', messages: esFailures,
  });
  assert.match(localApproval, /Toque la notificación de TensorPass/);
  const declined = refusalStep({ message: 'x', reason: 'declined' }, builtInMessages.es, {
    account: '', host: 'local', messages: esFailures,
  });
  assert.equal(declined.text, 'Para usar su IA aquí, vuelva a conectar y apruebe el sitio en TensorPass.');
});

test('Spanish dictation defaults to es-ES and keeps a matching browser region', () => {
  assert.equal(dictationLanguage('es', []), 'es-ES');
  assert.equal(dictationLanguage('es', ['en-US', 'es']), 'es-ES');
  assert.equal(dictationLanguage('es', ['fr-FR', 'es-MX', 'en-US']), 'es-MX');
});
