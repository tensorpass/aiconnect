// A load of the Web Components script that fails leaves the chat's stand-in, whose next press loads the script
// again, as the loader's header says, also for a chat the site opens from the start with its `open` attribute. The
// test runs the built loader on a page of its own, which holds the few parts of the DOM the loader reaches.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { loaderBundle } from '../../bundles.ts';

const ELEMENTS_SRC = 'https://cdn.example/aiconnect-elements.js';

interface Watch {
  target: FakeNode;
  notify: () => void;
}

const watches = new Set<Watch>();

// A node of the page: its attributes, children and listeners, and the properties the loader sets on it.
class FakeNode {
  readonly localName: string;
  readonly attributes = new Map<string, string>();
  readonly dataset: Record<string, string> = {};
  readonly children: FakeNode[] = [];
  readonly listeners: { type: string; listener: () => void; once: boolean }[] = [];
  readonly placedBefore: FakeNode[] = [];
  removed = false;
  src = '';

  constructor(localName: string) {
    this.localName = localName;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
    for (const watch of watches) {
      if (watch.target === this) {
        queueMicrotask(watch.notify);
      }
    }
  }

  toggleAttribute(name: string, on: boolean): void {
    if (on) {
      this.setAttribute(name, '');
    } else {
      this.attributes.delete(name);
    }
  }

  append(...nodes: (FakeNode | string)[]): void {
    this.children.push(...nodes.filter((node): node is FakeNode => typeof node !== 'string'));
  }

  prepend(node: FakeNode): void {
    this.children.unshift(node);
  }

  before(node: FakeNode): void {
    this.placedBefore.push(node);
  }

  remove(): void {
    this.removed = true;
  }

  attachShadow(): FakeNode {
    return this;
  }

  addEventListener(type: string, listener: () => void, options?: { once?: boolean }): void {
    this.listeners.push({ type, listener, once: options?.once === true });
  }

  dispatch(type: string): void {
    for (const entry of this.listeners.filter((each) => each.type === type)) {
      if (entry.once) {
        this.listeners.splice(this.listeners.indexOf(entry), 1);
      }
      entry.listener();
    }
  }
}

class FakeMutationObserver {
  readonly #watch: Watch;

  constructor(callback: () => void) {
    this.#watch = { target: new FakeNode('none'), notify: callback };
  }

  observe(target: FakeNode): void {
    watches.add(Object.assign(this.#watch, { target }));
  }

  disconnect(): void {
    watches.delete(this.#watch);
  }
}

const noStorage = { getItem: () => null, removeItem: () => undefined };

// A page with one chat that opens over it, from the start, and the scripts the loader adds to its head.
function pageWithOpenChat(): { chat: FakeNode; scripts: () => FakeNode[] } {
  const head = new FakeNode('head');
  const chat = new FakeNode('aiconnect-chat');
  chat.attributes.set('variant', 'popup');
  chat.attributes.set('open', '');
  chat.dataset.elementsSrc = ELEMENTS_SRC;
  Object.assign(globalThis, {
    document: {
      readyState: 'complete',
      head,
      querySelectorAll: () => [chat],
      getElementById: () => null,
      createElement: (name: string) => new FakeNode(name),
      createElementNS: (_namespace: string, name: string) => new FakeNode(name),
    },
    customElements: { get: () => undefined },
    location: { href: 'https://shop.example/' },
    MutationObserver: FakeMutationObserver,
  });
  for (const name of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(globalThis, name, { value: noStorage, configurable: true });
  }
  const scripts = () => head.children.filter((node) => node.localName === 'script' && !node.removed);
  return { chat, scripts };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('a failed load of a chat open from the start leaves a stand-in whose press loads the script again', async (t) => {
  const errors = t.mock.method(console, 'error', () => undefined);
  const { outputFiles } = await build({ ...loaderBundle, write: false, metafile: false });
  const { chat, scripts } = pageWithOpenChat();
  new Function(outputFiles[0].text)();

  const [standIn] = chat.placedBefore;
  const button = standIn.children.find((node) => node.localName === 'button');
  assert.ok(button, 'the loader draws the chat\'s button before the script arrives');
  assert.equal(scripts().length, 1, 'a chat open from the start loads the script at once');
  scripts()[0].dispatch('error');
  await settle();
  assert.equal(errors.mock.calls[0].arguments[0], `The AI Connect elements did not load from ${ELEMENTS_SRC}.`);
  assert.equal(standIn.removed, false, 'the failed load leaves the stand-in');

  button.dispatch('click');
  assert.equal(scripts().length, 1, 'the press on the stand-in loads the script again');
  assert.equal(scripts()[0].src, ELEMENTS_SRC);
  scripts()[0].dispatch('load');
  await settle();
  assert.equal(standIn.removed, true, 'the element\'s own button takes the stand-in\'s place');
  assert.ok(chat.hasAttribute('open'));
});
