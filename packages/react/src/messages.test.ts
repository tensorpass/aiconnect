import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  alreadyAddedLine, builtInMessages, builtInModuleMessages, installLabel, installText, walletWords,
} from './messages.ts';
import { builtInApprovalMessages } from './approvalMessages.ts';
import { builtInWebMessages } from './webAccountMessages.ts';
import { builtInConnectMessages } from './connect/connectMessages.ts';

test('in Safari the install step tells a visitor who added the wallet how to allow it on every website', () => {
  for (const messages of Object.values(builtInMessages)) {
    const line = alreadyAddedLine(messages, 'safari');
    assert.ok(line?.includes('AI Wallet') && line.includes('Safari'), line);
  }
  assert.equal(
    alreadyAddedLine(builtInMessages.en, 'safari'),
    'Already added? Click AI Wallet in Safari\'s toolbar and choose Always Allow on Every Website.',
  );
});

test('the waiting step says that the answer appears on this page', () => {
  assert.match(builtInMessages.en.waitingText, /the answer appears on this page/);
  assert.ok(builtInMessages.fr.waitingText.includes('La réponse'));
  assert.ok(builtInMessages.he.waitingText.includes('התשובה'));
  assert.ok(builtInMessages.ar.waitingText.includes('الإجابة'));
  assert.ok(builtInMessages.zh.waitingText.includes('答案'));
});

test('the waiting step tells a visitor whose wallet holds no AI account to add one, then to approve this site', () => {
  const steps = {
    en: ['Add an AI account', 'approve this site'],
    fr: ['un compte d\'IA', 'approuvez ce site'],
    he: ['חשבון בינה מלאכותית', 'אשרו את האתר הזה'],
    ar: ['حساب ذكاء اصطناعي', 'وافق على هذا الموقع'],
    zh: ['AI 账户', '批准这个网站'],
  };
  for (const [locale, [account, approval]] of Object.entries(steps)) {
    const { waitingText } = builtInMessages[locale as keyof typeof steps];
    const [added, approved] = [waitingText.indexOf(account), waitingText.indexOf(approval)];
    assert.ok(added > 0 && approved > added, waitingText);
  }
});

test('a browser that runs the wallet everywhere once it is added shows no such line', () => {
  for (const browser of ['chrome', 'edge', 'brave', 'opera', 'firefox', 'other'] as const) {
    assert.equal(alreadyAddedLine(builtInMessages.en, browser), undefined, browser);
  }
});

// "Copying" shares its Arabic word with the button that copies a code block, so the line said the wrong thing.
test('the Arabic line after a dictation says the words are being written, not copied', () => {
  const { transcribing, copyCode, codeCopied } = builtInModuleMessages.ar;
  assert.ok(copyCode.includes('نسخ') && codeCopied.includes('نسخ'));
  assert.equal(transcribing, 'جارٍ كتابة كلامك');
  assert.ok(!transcribing.includes('نسخ'), transcribing);
});

// 'الأداة' is a tool, a word the connect window never uses for the extension. The line after installing it says
// 'الإضافة', the extension, the word of its tag `byExtension`, and names no product, as the other languages do.
test('the Arabic line after installing the extension calls it the extension', () => {
  const line = builtInConnectMessages.ar.afterInstall;
  assert.ok(line.includes('الإضافة'), line);
  assert.ok(!line.includes('الأداة'), line);
  assert.ok(!line.includes('AI Wallet'), line);
});

test('every language explains the extension and app badges for the connect choices', () => {
  for (const [locale, copy] of Object.entries(builtInConnectMessages)) {
    assert.ok(copy.byExtensionHint.length > 0, `${locale}: byExtensionHint`);
    assert.ok(copy.byAppHint.length > 0, `${locale}: byAppHint`);
    assert.notEqual(copy.byExtensionHint, copy.byExtension, `${locale}: byExtensionHint`);
    assert.notEqual(copy.byAppHint, copy.byApp, `${locale}: byAppHint`);
  }
  assert.equal(builtInConnectMessages.en.byExtensionHint, 'Requires browser extension');
});

test('the install step names the visitor\'s browser, or says their browser for one the wallet does not name', () => {
  assert.equal(
    installText(builtInMessages.en, 'chrome'),
    'Add AI Wallet to Chrome and this site answers with the AI plan you already pay for: ChatGPT, Claude, Gemini, '
      + 'Grok and more.',
  );
  assert.match(installText(builtInMessages.en, 'other'), /^Add AI Wallet to your browser and this site answers/);
  assert.match(installText(builtInMessages.fr, 'firefox'), /^Ajoutez AI Wallet à Firefox et ce site répond/);
  for (const messages of Object.values(builtInMessages)) {
    const named = installText(messages, 'edge');
    const unnamed = installText(messages, 'other');
    assert.ok(named.includes('Edge') && named.includes('ChatGPT') && named.includes('Grok'), named);
    assert.ok(!/Chrome|Edge|Brave|Opera|Firefox|Safari/.test(unnamed) && unnamed.includes('Gemini'), unnamed);
  }
});

test('the install button names the visitor\'s browser, or installs the wallet in a browser it does not name', () => {
  assert.equal(installLabel(builtInMessages.en, 'brave'), 'Add to Brave');
  assert.equal(installLabel(builtInMessages.en, 'other'), 'Install AI Wallet');
});

test('the steps around a wallet name TensorPass in the app and over the local connection, AI Wallet elsewhere', () => {
  const local = walletWords(builtInMessages.en, 'local');
  assert.equal(local.connectText, 'TensorPass answers this site with the AI plan you already pay for.');
  assert.equal(local.connectButton, 'Connect TensorPass');
  assert.equal(walletWords(builtInMessages.en, 'app').waitingTitle, 'Continue in TensorPass');
  assert.equal(walletWords(builtInMessages.en, 'extension').connectButton, 'Connect AI Wallet');
  assert.equal(walletWords(builtInMessages.en, null).checking, 'Looking for AI Wallet');
  for (const messages of Object.values(builtInMessages)) {
    for (const host of ['extension', 'app', 'local', null] as const) {
      const words = Object.values(walletWords(messages, host));
      assert.ok(words.every((line) => !line.includes('{wallet}')), words.join(' | '));
      assert.ok(words.every((line) => !/\b[dl]'(AI Wallet|TensorPass)/.test(line)), words.join(' | '));
    }
  }
});

test('the refusal of a file over the count reads right for any count, one included', () => {
  assert.equal(builtInModuleMessages.en.attachRefusedCount.replaceAll('{count}', '1'),
    'Too many files to attach. Limit per question: 1.');
  // Chinese counts with a measure word and no plural; every other language gives the count after a colon.
  for (const [locale, messages] of Object.entries(builtInModuleMessages)) {
    const pattern = locale === 'zh' ? /最多添加 \{count\} 个文件/ : /:\s?\{count\}\.$/u;
    assert.match(messages.attachRefusedCount.replace('\u00a0', ' '), pattern, locale);
  }
});

test('a French text keeps its question mark, colon, exclamation mark and semicolon on the line before', () => {
  const texts = (value: unknown): string[] => {
    if (typeof value === 'string') {
      return [value];
    }
    if (typeof value === 'function') {
      return texts(value('Chrome'));
    }
    if (value && typeof value === 'object') {
      return Object.values(value).flatMap(texts);
    }
    return [];
  };
  const french = [builtInMessages.fr, builtInModuleMessages.fr, builtInApprovalMessages.fr, builtInWebMessages.fr];
  for (const text of french.flatMap(texts)) {
    assert.doesNotMatch(text, / [?:!;]/, text);
  }
});
