// Whatever loads the Web Components script, each chat that opens over the page shows its own button in place of the
// button the loader drew for it (the stand-in), as the loader's header says: here a search bar near the screen loads
// the script, and the side panel's stand-in leaves once the panel drew its own button. The test runs the built
// loader on a page of its own, which holds the few parts of the DOM the loader reaches.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { loaderBundle } from '../../bundles.ts';

const ELEMENTS_SRC = 'https://cdn.example/aiconnect-elements.js';

// A node of the page: its attributes, children and listeners, and the properties the loader sets on it.
class FakeNode {
  readonly localName: string;
  readonly attributes = new Map<string, string>();
  readonly dataset: Record<string, string> = {};
  readonly children: FakeNode[] = [];
  readonly listeners: { type: string; listener: () => void }[] = [];
  readonly placedBefore: FakeNode[] = [];
  // Set once the element is defined: its shadow root, whose mount holds the module it drew.
  shadowRoot: { querySelector: () => { childElementCount: number } } | null = null;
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

  addEventListener(type: string, listener: () => void): void {
    this.listeners.push({ type, listener });
  }

  dispatch(type: string): void {
    for (const entry of this.listeners.filter((each) => each.type === type)) {
      entry.listener();
    }
  }
}

class FakeMutationObserver {
  observe(): void {
    // The panel's open attribute does not change in this test.
  }

  disconnect(): void {
    // Nothing to stop.
  }
}

// The observers of the elements in the page's flow, which the test brings near the screen.
const nearScreen: (() => void)[] = [];

class FakeIntersectionObserver {
  readonly #callback: (entries: { isIntersecting: boolean }[]) => void;

  constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
    this.#callback = callback;
  }

  observe(): void {
    nearScreen.push(() => this.#callback([{ isIntersecting: true }]));
  }

  disconnect(): void {
    // Nothing to stop.
  }
}

// The browser's registry of custom elements: the Web Components script defines both elements as it runs, which
// upgrades the elements of the page, each drawing its module in its shadow root.
function registry(elements: FakeNode[]) {
  const defined = new Set<string>();
  const waiting = new Map<string, () => void>();
  const ready = new Map<string, Promise<void>>();
  return {
    get: (name: string) => (defined.has(name) ? class {} : undefined),
    whenDefined(name: string): Promise<void> {
      if (!ready.has(name)) {
        ready.set(name, new Promise((resolve) => waiting.set(name, resolve)));
      }
      return defined.has(name) ? Promise.resolve() : ready.get(name)!;
    },
    defineAll(): void {
      for (const name of ['aiconnect-chat', 'aiconnect-search']) {
        defined.add(name);
        for (const element of elements.filter((each) => each.localName === name)) {
          element.shadowRoot = { querySelector: () => ({ childElementCount: 1 }) };
        }
        waiting.get(name)?.();
      }
    },
  };
}

const noStorage = { getItem: () => null, removeItem: () => undefined };

// A page with a search bar in its flow and a side panel opened from its button, both loaded by the loader.
function pageWithSearchAndPanel() {
  const head = new FakeNode('head');
  const search = new FakeNode('aiconnect-search');
  search.dataset.elementsSrc = ELEMENTS_SRC;
  const panel = new FakeNode('aiconnect-chat');
  panel.attributes.set('variant', 'panel');
  panel.dataset.elementsSrc = ELEMENTS_SRC;
  const customElements = registry([search, panel]);
  Object.assign(globalThis, {
    document: {
      readyState: 'complete',
      head,
      querySelectorAll: () => [search, panel],
      getElementById: () => null,
      createElement: (name: string) => new FakeNode(name),
      createElementNS: (_namespace: string, name: string) => new FakeNode(name),
    },
    customElements,
    location: { href: 'https://shop.example/' },
    MutationObserver: FakeMutationObserver,
    IntersectionObserver: FakeIntersectionObserver,
  });
  for (const name of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(globalThis, name, { value: noStorage, configurable: true });
  }
  const scripts = () => head.children.filter((node) => node.localName === 'script' && !node.removed);
  return { panel, customElements, scripts };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('a side panel\'s stand-in leaves once the panel draws its own button, whatever loaded the script', async () => {
  const { outputFiles } = await build({ ...loaderBundle, write: false, metafile: false });
  const { panel, customElements, scripts } = pageWithSearchAndPanel();
  new Function(outputFiles[0].text)();

  const [standIn] = panel.placedBefore;
  assert.ok(standIn, 'the loader draws the panel\'s button before the script arrives');
  assert.equal(scripts().length, 0, 'nothing loads before the visitor reaches for a chat or the search bar nears');

  nearScreen.forEach((near) => near());
  assert.equal(scripts().length, 1, 'the search bar near the screen loads the script');
  assert.equal(scripts()[0].src, ELEMENTS_SRC);
  // The script runs, defines both elements, and then fires its load event.
  customElements.defineAll();
  scripts()[0].dispatch('load');
  await settle();

  assert.equal(standIn.removed, true, 'the panel\'s own button takes the stand-in\'s place');
});
