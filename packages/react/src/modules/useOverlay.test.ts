// The module the visitor left open, as it opens again on the page that took its conversation back (useOverlay.ts), on
// the stand-ins of React (chatHook.testing.ts). A module the page shows open already has nothing to open, so its site
// hears of no opening.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cells, useOverlay as overlayOnCells } from '../chatHook.testing.ts';
import { keepOpen, reopens } from '../savedConversation.ts';
import type { AiOverlayProps } from './types.ts';

const KEY = 'aiconnect:chat:popup:test';

// A page whose tab keeps a popup the visitor left open, on a phone or on a wider screen. `heard` holds what the site
// was told, and `draw` renders the popup and runs the effect that opens it again, once the page took the conversation
// back when `restored` says so.
function openPage(t: { after: (cleanup: () => void) => void }, props: AiOverlayProps, phone = false) {
  const values = new Map<string, string>();
  const sessionStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
  const matchMedia = () => ({ matches: phone });
  Object.assign(globalThis, { window: { sessionStorage, matchMedia } });
  t.after(() => void Reflect.deleteProperty(globalThis, 'window'));
  cells.values = [];
  cells.context = { isPickerOpen: false };
  keepOpen(KEY, true);
  const heard: unknown[] = [];
  const onOpenChange: AiOverlayProps['onOpenChange'] = (open, detail) => void heard.push([open, detail]);
  const render = (restored: boolean) => {
    cells.cursor = 0;
    cells.effects = [];
    return overlayOnCells({ ...props, onOpenChange }, 'phone', { key: KEY, restored });
  };
  const draw = (restored: boolean) => {
    render(restored);
    const reopening = cells.effects.filter((effect) => String(effect).includes('reopens('));
    assert.equal(reopening.length, 1);
    reopening[0]();
    return render(restored).open;
  };
  return { heard, draw };
}

test('a popup the visitor left open opens again once, and its site hears it was restored', (t) => {
  const { heard, draw } = openPage(t, {});
  assert.equal(draw(false), false, 'closed until the page took the conversation back');
  assert.equal(draw(true), true);
  assert.equal(draw(true), true);
  assert.deepEqual(heard, [[true, { restored: true }]]);
});

const alreadyOpen = { 'by itself': { defaultOpen: true }, 'through its site': { open: true } };
for (const [name, props] of Object.entries(alreadyOpen)) {
  test(`a popup open already ${name} tells its site of no second opening, and stays kept as open`, (t) => {
    const { heard, draw } = openPage(t, props);
    assert.equal(draw(true), true);
    assert.deepEqual(heard, []);
    assert.equal(reopens(KEY, false), true);
  });
}

test('a popup the visitor left open stays closed on a phone, where it would cover the page', (t) => {
  const { heard, draw } = openPage(t, {}, true);
  assert.equal(draw(true), false);
  assert.deepEqual(heard, []);
});
