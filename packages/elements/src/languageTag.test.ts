// The reading of a site's language tag by the modules and by the stand in button: a code the modules ship as
// written, else the language before the first - or _. A Chinese tag that names Taiwan or the traditional
// script gives the traditional copy, and every other Chinese tag the simplified one.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builtInModuleMessages } from '@tensorpass/aiconnect-react';
import { builtInLauncherMessages } from '@tensorpass/aiconnect-react/launcher';
import { spokenLanguage } from './languageTag.ts';

test('a Chinese tag gives the copy of its script: traditional for Taiwan and Hant, simplified else', () => {
  const tags = { 'zh-TW': 'zh-TW', 'zh-Hant': 'zh-TW', 'zh-Hans-CN': 'zh', 'zh-HK': 'zh', 'zh_CN': 'zh' };
  for (const [tag, language] of Object.entries(tags)) {
    assert.equal(spokenLanguage(tag, builtInModuleMessages), language, tag);
    assert.equal(spokenLanguage(tag, builtInLauncherMessages), language, tag);
  }
});

test('a tag of a language the modules do not ship gives no language', () => {
  for (const tag of ['xx-YY', 'xx', 'de-AT', '', '__proto__', 'constructor']) {
    assert.equal(spokenLanguage(tag, builtInModuleMessages), undefined, tag);
    assert.equal(spokenLanguage(tag, builtInLauncherMessages), undefined, tag);
  }
});

test('the stand in button reads ar-EG as the Arabic copy, drawn right to left', () => {
  const copy = builtInLauncherMessages[spokenLanguage('ar-EG', builtInLauncherMessages) ?? 'en'];
  assert.equal(copy, builtInLauncherMessages.ar);
  assert.equal(copy.dir, 'rtl');
});
