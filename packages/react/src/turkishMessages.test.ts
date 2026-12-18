// Turkish as a built in language: every copy a visitor reads has a Turkish entry with the keys and the
// placeholders of the English one, and no placeholder takes a case ending, since a Turkish ending after a name
// follows the name's last vowel and `{wallet}`, `{account}`, `{name}` and `{plan}` stand for names that differ.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builtInApprovalMessages } from './approvalMessages.ts';
import { builtInLauncherMessages } from './launcher.ts';
import {
  builtInFailureMessages, builtInMessages, builtInModuleMessages, installText, walletWords,
} from './messages.ts';
import { dictationLanguage } from './modules/parts/dictation/dictationLanguage.ts';
import { builtInWebMessages } from './webAccountMessages.ts';

// Each text of a copy by its path, with the browser of the install step's functions named.
function texts(copy: unknown, path = ''): Map<string, string> {
  const found = new Map<string, string>();
  if (typeof copy === 'string') {
    found.set(path, copy);
  } else if (typeof copy === 'function') {
    found.set(path, (copy as (browser: string) => string)('Edge'));
  } else if (copy && typeof copy === 'object') {
    for (const [key, value] of Object.entries(copy)) {
      for (const [inner, text] of texts(value, `${path}.${key}`)) {
        found.set(inner, text);
      }
    }
  }
  return found;
}

// The placeholders a text holds, each once: a line may name the wallet once where English names it twice.
const placeholders = (text: string) => [...new Set([...text.matchAll(/\{\w+\}/g)].map((match) => match[0]))].sort();

const COPIES = {
  picker: builtInMessages,
  modules: builtInModuleMessages,
  web: builtInWebMessages,
  approval: builtInApprovalMessages,
  failures: builtInFailureMessages,
  launcher: builtInLauncherMessages,
};

test('every copy a visitor reads has Turkish, with the keys and the placeholders of English', () => {
  for (const [name, copy] of Object.entries(COPIES)) {
    assert.ok(Object.hasOwn(copy, 'tr'), `${name} has no Turkish`);
    const english = texts((copy as Record<string, unknown>).en);
    const turkish = texts((copy as Record<string, unknown>).tr);
    assert.deepEqual([...turkish.keys()], [...english.keys()], name);
    for (const [path, text] of english) {
      assert.deepEqual(placeholders(turkish.get(path)!), placeholders(text), `${name}${path}: ${turkish.get(path)}`);
    }
  }
});

test('no Turkish placeholder takes a case ending, so each line reads right for every name', () => {
  for (const [name, copy] of Object.entries(COPIES)) {
    for (const [path, text] of texts((copy as Record<string, unknown>).tr)) {
      assert.doesNotMatch(text, /\}['’]/, `${name}${path}: ${text}`);
    }
  }
});

test('the Turkish connect window reads left to right and names the visitor\'s wallet and browser', () => {
  assert.equal(builtInMessages.tr.dir, 'ltr');
  assert.equal(builtInModuleMessages.tr.dir, 'ltr');
  assert.equal(walletWords(builtInMessages.tr, 'app').connectButton, 'TensorPass ile bağlan');
  assert.equal(walletWords(builtInMessages.tr, 'extension').connectButton, 'AI Wallet ile bağlan');
  assert.match(installText(builtInMessages.tr, 'chrome'), /^AI Wallet eklentisini Chrome tarayıcısına ekleyin/);
  assert.match(installText(builtInMessages.tr, 'other'), /^AI Wallet eklentisini tarayıcınıza ekleyin/);
});

test('a Turkish visitor dictates in Turkish, with the region of their browser or Türkiye\'s', () => {
  assert.equal(dictationLanguage('tr', ['en-US']), 'tr-TR');
  assert.equal(dictationLanguage('tr', ['tr-CY', 'en-US']), 'tr-CY');
});
