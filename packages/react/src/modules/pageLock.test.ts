import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitToViewport, lockPageScroll, releaseViewport, VIEWPORT_HEIGHT, VIEWPORT_TOP } from './pageLock.ts';

// A window that scrolls where it is told and calls its scroll listeners, as a browser does after a scroll.
function view(scrollX: number, scrollY: number) {
  const listeners = new Set<() => void>();
  const moves: [number, number][] = [];
  const window = {
    scrollX,
    scrollY,
    moves,
    listeners,
    scrollTo({ left = 0, top = 0, behavior }: ScrollToOptions) {
      assert.equal(behavior, 'instant');
      moves.push([left, top]);
      window.scrollX = left;
      window.scrollY = top;
    },
    addEventListener: (_type: 'scroll', listener: () => void) => void listeners.add(listener),
    removeEventListener: (_type: 'scroll', listener: () => void) => void listeners.delete(listener),
    // A scroll the page's code or the browser makes, then the scroll event.
    scrollBy(y: number) {
      window.scrollY += y;
      listeners.forEach((listener) => listener());
    },
  };
  return window;
}

// A page of its own for each test: the document that keeps the shared hold, the root's inline style and the window.
function page(overflow: string, overscrollBehavior: string, window = view(0, 0)) {
  return { document: {}, style: { overflow, overscrollBehavior }, view: window };
}

test('the lock holds the page and gives back the values the site had set', () => {
  const held = page('clip', 'auto', view(0, 120));
  const release = lockPageScroll(held);
  assert.deepEqual(held.style, { overflow: 'hidden', overscrollBehavior: 'none' });
  release();
  assert.deepEqual(held.style, { overflow: 'clip', overscrollBehavior: 'auto' });
});

test('the release leaves an inline style the site never set empty', () => {
  const held = page('', '');
  lockPageScroll(held)();
  assert.deepEqual(held.style, { overflow: '', overscrollBehavior: '' });
});

test('the page stays where the visitor left it while held, and the release stops holding it', () => {
  const held = page('', '', view(0, 149));
  const release = lockPageScroll(held);
  held.view.scrollBy(300);
  assert.equal(held.view.scrollY, 149);
  assert.deepEqual(held.view.moves, [[0, 149]]);
  release();
  assert.equal(held.view.listeners.size, 0);
  held.view.scrollBy(300);
  assert.equal(held.view.scrollY, 449);
  assert.deepEqual(held.view.moves, [[0, 149]]);
});

test('the release puts back a position the page left without a scroll event', () => {
  const held = page('', '', view(0, 149));
  const release = lockPageScroll(held);
  held.view.scrollY = 412;
  release();
  assert.deepEqual(held.view.moves, [[0, 149]]);
});

for (const order of ['opened', 'reverse']) {
  test(`two modules closed in the ${order} order give the page back once the last one closes`, () => {
    const held = page('auto', 'contain', view(0, 80));
    const first = lockPageScroll(held);
    const second = lockPageScroll(held);
    assert.equal(held.view.listeners.size, 1);
    const [early, late] = order === 'opened' ? [first, second] : [second, first];
    early();
    assert.deepEqual(held.style, { overflow: 'hidden', overscrollBehavior: 'none' });
    held.view.scrollBy(40);
    assert.equal(held.view.scrollY, 80);
    late();
    assert.deepEqual(held.style, { overflow: 'auto', overscrollBehavior: 'contain' });
    assert.equal(held.view.listeners.size, 0);
  });
}

test('a module that covers the screen after the others closed saves the site\'s values again', () => {
  const held = page('', '');
  const first = lockPageScroll(held);
  const second = lockPageScroll(held);
  first();
  second();
  held.style.overflow = 'clip';
  const third = lockPageScroll(held);
  third();
  assert.deepEqual(held.style, { overflow: 'clip', overscrollBehavior: '' });
});

// React's StrictMode runs an effect, its cleanup and the effect again on mount.
test('the lock, release and lock again of StrictMode leave one hold that gives the site\'s values back', () => {
  const held = page('auto', '');
  const other = lockPageScroll(held);
  lockPageScroll(held)();
  const strict = lockPageScroll(held);
  assert.equal(held.view.listeners.size, 1);
  other();
  assert.deepEqual(held.style, { overflow: 'hidden', overscrollBehavior: 'none' });
  strict();
  assert.deepEqual(held.style, { overflow: 'auto', overscrollBehavior: '' });
  assert.equal(held.view.listeners.size, 0);
});

// The React package a site bundles and the elements script each carry their own copy of this file. A second
// import of the file under another address loads a second copy, as the second bundle does.
test('two copies of the lock on one page share its hold', async () => {
  const address = new URL('./pageLock.ts?copy=elements', import.meta.url).href;
  const copy: typeof import('./pageLock.ts') = await import(address);
  assert.notEqual(copy.lockPageScroll, lockPageScroll);
  const held = page('', '', view(0, 60));
  const react = lockPageScroll(held);
  const elements = copy.lockPageScroll(held);
  assert.equal(held.view.listeners.size, 1);
  react();
  assert.deepEqual(held.style, { overflow: 'hidden', overscrollBehavior: 'none' });
  elements();
  assert.deepEqual(held.style, { overflow: '', overscrollBehavior: '' });
  assert.equal(held.view.listeners.size, 0);
});

test('the layer follows the visual viewport and lets go of it on release', () => {
  const properties = new Map<string, string>();
  const style = {
    setProperty: (name: string, value: string) => void properties.set(name, value),
    removeProperty: (name: string) => {
      properties.delete(name);
      return '';
    },
  };
  fitToViewport(style, { offsetTop: 0, height: 740 });
  fitToViewport(style, { offsetTop: 96, height: 412.5 });
  assert.deepEqual(Object.fromEntries(properties), { [VIEWPORT_TOP]: '96px', [VIEWPORT_HEIGHT]: '412.5px' });
  releaseViewport(style);
  assert.equal(properties.size, 0);
});
