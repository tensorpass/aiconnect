// Which settings the page's one client takes: the connecting element's own attributes, then the data attributes of
// the script tag, then those of another AI Connect element of the page. The elements connect in the order
// index.ts defines them, not in the order the page writes them, so a page whose site key sits on its search element
// still gives the client that key.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settingOf } from './pageClient.ts';

function fakeElement(attributes: Record<string, string>): HTMLElement {
  return {
    localName: 'aiconnect-chat',
    getAttribute: (name: string) => (name in attributes ? attributes[name] : null),
  } as unknown as HTMLElement;
}

// The page's two lookups: the script tag of a data attribute, and the first element that carries an attribute.
function fakePage({ script, elements = [] }: { script?: string; elements?: Record<string, string>[] }) {
  return {
    querySelector(selector: string) {
      if (selector.startsWith('script[')) {
        return script === undefined ? null : fakeElement({ 'data-site-key': script });
      }
      const found = elements.find((attributes) => attributes['site-key'] !== undefined);
      return found === undefined ? null : fakeElement(found);
    },
  } as unknown as Document;
}

test('the key of another element of the page is the page\'s key, when the connecting element has none', () => {
  const page = fakePage({ elements: [{}, { 'site-key': 'tpk_page' }] });
  assert.equal(settingOf(fakeElement({}), 'site-key', page), 'tpk_page');
});

test('the connecting element\'s own key wins, then the script tag\'s', () => {
  const page = fakePage({ script: 'tpk_script', elements: [{ 'site-key': 'tpk_other' }] });
  assert.equal(settingOf(fakeElement({ 'site-key': 'tpk_own' }), 'site-key', page), 'tpk_own');
  assert.equal(settingOf(fakeElement({}), 'site-key', page), 'tpk_script');
});

test('a page with no key anywhere gives none', () => {
  assert.equal(settingOf(fakeElement({}), 'site-key', fakePage({ elements: [{}] })), undefined);
});
