// Character references decoded as the browser decodes them in an attribute's value, so the guard reads the
// address the browser follows.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeCharacterReferences } from './characterReferences.ts';

test('decodes named, decimal and hex references, with or without their semicolon', () => {
  assert.equal(decodeCharacterReferences('&sol;&sol;evil.example'), '//evil.example');
  assert.equal(decodeCharacterReferences('&#47;&#47;evil.example'), '//evil.example');
  assert.equal(decodeCharacterReferences('&#x2F;&#X2f;evil.example'), '//evil.example');
  assert.equal(decodeCharacterReferences('&#x2F&#47evil.example'), '//evil.example');
  assert.equal(decodeCharacterReferences('javascript&colon;alert(1)'), 'javascript:alert(1)');
  assert.equal(decodeCharacterReferences('a&Tab;b&NewLine;c'), 'a\tb\nc');
  assert.equal(decodeCharacterReferences('&fjlig;'), 'fj');
});

test('leading zeros count for nothing, and zero, a surrogate or a number past Unicode is U+FFFD', () => {
  assert.equal(decodeCharacterReferences('&#0000000000047;&#x00000000002f;'), '//');
  assert.equal(decodeCharacterReferences('&#x110000;&#xD800;&#0;&#99999999999999999999;'), '\ufffd'.repeat(4));
  assert.equal(decodeCharacterReferences('&#x80;&#x9F;'), '€Ÿ');
});

test('a reference without digits or a name of the table stays as written', () => {
  assert.equal(decodeCharacterReferences('&#;&#x;&#xg;&;&unknown;'), '&#;&#x;&#xg;&;&unknown;');
  // A reference to a letter of another script changes no scheme, slash or host separator, so it stays as written.
  assert.equal(decodeCharacterReferences('caf&eacute;'), 'caf&eacute;');
});

test('in an attribute, a name without its semicolon followed by = or a letter or digit stays as written', () => {
  assert.equal(decodeCharacterReferences('/search?a=1&amp=2&ltx&gt;'), '/search?a=1&amp=2&ltx>');
  assert.equal(decodeCharacterReferences('a&lt b&quot'), 'a< b"');
  assert.equal(decodeCharacterReferences('&amp=2', false), '&=2');
});
