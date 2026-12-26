// The loader's weight and when it loads the Web Components script at once: under Shopify's 10 KB for an app embed's
// script, raw as Shopify measures it, with no React in it, idle on a cold visit with a closed overlay, and immediate
// when a web sign in returns, a phone hand over lands or a tab keeps an active connection, conversation or MCP task.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { LOADER_LIMIT_BYTES, loaderBundle } from '../../bundles.ts';

interface LoaderPage {
  href: string;
  local?: Record<string, string>;
  session?: Record<string, string>;
  blockSession?: boolean;
  elements?: (string | undefined)[];
}

function makeStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

function makeNode(tag: string) {
  return {
    tag, src: '', async: false, id: '', textContent: '', type: '', dir: '', className: '', title: '', dataset: {},
    setAttribute() {}, toggleAttribute() {}, addEventListener() {}, remove() {}, append() {},
    attachShadow: () => ({ activeElement: null, append() {} }),
  };
}

function makeChat(elementsSrc?: string) {
  return {
    localName: 'aiconnect-chat',
    dataset: elementsSrc ? { elementsSrc } : {},
    shadowRoot: null,
    hasAttribute: () => false,
    getAttribute: (name: string) => (name === 'variant' ? 'popup' : null),
    setAttribute() {},
    before() {},
  };
}

function runBuiltLoader(script: string, options: LoaderPage): string[] {
  const loaded: string[] = [];
  const chats = (options.elements ?? ['/aiconnect-elements.js']).map((src) => makeChat(src));
  const localStorage = makeStorage(options.local);
  const sessionStorage = makeStorage(options.session);
  const url = new URL(options.href);
  const window: Record<string, unknown> = {};
  if (options.blockSession) {
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new Error('Blocked storage');
      },
    });
  } else {
    window.sessionStorage = sessionStorage;
  }
  const document = {
    readyState: 'complete',
    head: {
      prepend() {},
      append(node: { tag: string; src: string }) {
        if (node.tag === 'script') {
          loaded.push(node.src);
        }
      },
    },
    getElementById: () => null,
    querySelectorAll: () => chats,
    createElement: (tag: string) => makeNode(tag),
    createElementNS: (_ns: string, tag: string) => makeNode(tag),
  };
  const sandbox = {
    URL, console: { error() {} }, window, document, localStorage,
    location: { href: url.href, hash: url.hash, origin: url.origin },
    customElements: { get: () => undefined, whenDefined: () => new Promise(() => {}) },
    MutationObserver: class { observe() {} disconnect() {} },
    IntersectionObserver: class { observe() {} disconnect() {} },
  };
  if (options.blockSession) {
    Object.defineProperty(sandbox, 'sessionStorage', {
      get() {
        throw new Error('Blocked storage');
      },
    });
  } else {
    Object.assign(sandbox, { sessionStorage });
  }
  vm.runInNewContext(script, sandbox);
  return loaded;
}

test('the loader stays under the 10 KB of an app embed script, without React', async () => {
  const { outputFiles } = await build({ ...loaderBundle, write: false, metafile: false });
  const code = outputFiles[0].contents;
  const gzipped = gzipSync(code).length;
  console.log(`aiconnect-loader.js: ${code.length} bytes, ${gzipped} bytes gzipped`);
  assert.ok(code.length < LOADER_LIMIT_BYTES, `${code.length} bytes`);
  assert.ok(gzipped < code.length / 2, `${gzipped} bytes gzipped`);
  const text = outputFiles[0].text;
  assert.ok(!text.includes('createRoot') && !text.includes('react.production'), 'React is not in the loader');
  assert.ok(text.includes('data-elements-src') || text.includes('elementsSrc'), 'the loader reads the script address');
});

test('the loader stays idle on a cold visit and loads at once for hand overs and sign in returns', async () => {
  const { outputFiles } = await build({ ...loaderBundle, write: false, metafile: false });
  const script = outputFiles[0].text;

  assert.deepEqual(runBuiltLoader(script, { href: 'https://shop.example/books' }), []);
  assert.deepEqual(runBuiltLoader(script, { href: 'https://shop.example/books#reviews' }), []);
  assert.deepEqual(runBuiltLoader(script, { href: 'https://shop.example/books', blockSession: true }), []);

  const expected = ['/aiconnect-elements.js'];
  assert.deepEqual(
    runBuiltLoader(script, { href: 'https://shop.example/#tensorpass-bind=session.code' }),
    expected,
    '#tensorpass-bind= loads the Web Components script at once',
  );
  assert.deepEqual(
    runBuiltLoader(script, { href: 'https://shop.example/books#aiconnect-draft=Cancel%20my%20order' }),
    expected,
    '#aiconnect-draft= loads the Web Components script at once',
  );
  assert.deepEqual(
    runBuiltLoader(script, { href: 'https://shop.example/#tensorpass-bind=session.code', blockSession: true }),
    expected,
    'a blocked sessionStorage still lets a hand over fragment load at once',
  );
  assert.deepEqual(
    runBuiltLoader(script, {
      href: 'https://shop.example/books?code=c1&state=s1',
      local: { 'aiconnect:sign-in-window': JSON.stringify({ state: 's1', account: 'tensorpass', expiresAt: 9e15 }) },
      elements: [undefined, '/aiconnect-elements.js'],
    }),
    expected,
    'a sign in return finds data-elements-src past an element without it',
  );
});

test('the loader loads at once when sessionStorage holds a local connection, conversation or MCP task', async () => {
  const { outputFiles } = await build({ ...loaderBundle, write: false, metafile: false });
  const script = outputFiles[0].text;

  assert.deepEqual(runBuiltLoader(script, {
    href: 'https://shop.example/books',
    session: { 'cart:id': '12', 'aiconnect:other': '1', 'tensorpass.localConnection.other': '1' },
  }), []);

  const expected = ['/aiconnect-elements.js'];
  for (const key of [
    'tensorpass.localConnection',
    'tensorpass.localConnection.draft',
    'aiconnect:chat:popup:1a2b',
    'aiconnect:task:conv1:https://shop.example/mcp:call_0',
  ]) {
    assert.deepEqual(
      runBuiltLoader(script, { href: 'https://shop.example/books', session: { [key]: '1' } }),
      expected,
      `${key} loads the Web Components script at once`,
    );
  }
});
