import assert from 'node:assert/strict';
import test from 'node:test';
import { isObscuredByLayer } from './obscuredFocus.ts';

const panel = { left: 1050, right: 1470, top: 0, bottom: 835, width: 420, height: 835 };

test('an element completely inside the side panel bounds is obscured', () => {
  const hiddenLink = { left: 1120, right: 1240, top: 720, bottom: 744, width: 120, height: 24 };
  assert.equal(isObscuredByLayer(hiddenLink, panel), true);
});

test('an element beside the side panel is not obscured', () => {
  const visibleLink = { left: 200, right: 320, top: 720, bottom: 744, width: 120, height: 24 };
  assert.equal(isObscuredByLayer(visibleLink, panel), false);
});

test('an element partially overlapping the side panel edge stays partly visible', () => {
  const partialLink = { left: 980, right: 1100, top: 720, bottom: 744, width: 120, height: 24 };
  assert.equal(isObscuredByLayer(partialLink, panel), false);
});

test('a closed or zero-sized layer obscures nothing', () => {
  const link = { left: 1120, right: 1240, top: 720, bottom: 744, width: 120, height: 24 };
  assert.equal(isObscuredByLayer(link, { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }), false);
});
