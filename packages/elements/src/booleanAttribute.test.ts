// The reading of an attribute that turns something on: present and on, unless it reads `false`, which React 18 and
// Vue 3 write for a false boolean bound to an attribute of a custom element.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOn } from './booleanAttribute.ts';

function fakeElement(attributes: Record<string, string>): Element {
  return {
    getAttribute: (name: string) => (name in attributes ? attributes[name] : null),
  } as unknown as Element;
}

test('an attribute is on alone or with any value but false, and off when absent or false', () => {
  const read = (value?: string) => isOn(fakeElement(value === undefined ? {} : { open: value }), 'open');
  assert.equal(read(), false);
  assert.equal(read('false'), false);
  assert.equal(read(' false '), false);
  assert.equal(read(''), true);
  assert.equal(read('open'), true);
  assert.equal(read('true'), true);
});
