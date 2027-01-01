// Tests of WebMCP registration: detection of the browser API, the call through the source, a failed
// registration that rolls back, and unregistering.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { toolError } from './toolError.ts';
import type { ToolCallOptions, ToolDefinition, ToolResultPart, ToolSource } from './types.ts';
import { registerWebMcpTools } from './webMcp.ts';

interface RegisteredTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint: boolean };
  execute(
    input: Record<string, unknown>,
    options?: { signal?: AbortSignal },
  ): Promise<string | ToolResultPart[]>;
}

interface FakeModelContext {
  registered: Map<string, RegisteredTool>;
  registerTool(tool: RegisteredTool, options?: { signal?: AbortSignal }): Promise<void>;
}

const GLOBALS = ['document', 'navigator'] as const;
const previous = GLOBALS.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);

function setGlobal(name: (typeof GLOBALS)[number], value: unknown): void {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

afterEach(() => {
  for (const [name, descriptor] of previous) {
    if (descriptor) {
      Object.defineProperty(globalThis, name, descriptor);
    } else {
      Reflect.deleteProperty(globalThis, name);
    }
  }
});

function fakeModelContext(refuse: (name: string) => Promise<void> | void = () => {}): FakeModelContext {
  const registered = new Map<string, RegisteredTool>();
  return {
    registered,
    async registerTool(tool, options) {
      options?.signal?.throwIfAborted();
      await refuse(tool.name);
      if (registered.has(tool.name)) {
        throw new DOMException(`${tool.name} is taken`, 'InvalidStateError');
      }
      registered.set(tool.name, tool);
      options?.signal?.addEventListener('abort', () => {
        registered.delete(tool.name);
      }, { once: true });
    },
  };
}

const SEARCH: ToolDefinition = {
  name: 'search',
  description: 'Finds books',
  inputSchema: { type: 'object', properties: { q: { type: 'string' } } },
  annotations: { readOnlyHint: true, destructiveHint: false },
};

const ORDER: ToolDefinition = {
  name: 'order',
  description: 'Orders a book',
  inputSchema: { type: 'object', properties: { id: { type: 'string' } } },
};

function sourceOf(
  tools: ToolDefinition[],
  callTool: ToolSource['callTool'] = async (name, args) => `${name}:${JSON.stringify(args)}`,
): ToolSource & { listed: number } {
  const source = {
    listed: 0,
    async listTools() {
      source.listed += 1;
      return tools;
    },
    callTool,
  };
  return source;
}

test('registers tools on document.modelContext and not on navigator.modelContext', async () => {
  const documentContext = fakeModelContext();
  const navigatorContext = fakeModelContext();
  setGlobal('document', { modelContext: documentContext });
  setGlobal('navigator', { modelContext: navigatorContext });

  const unregister = await registerWebMcpTools(sourceOf([SEARCH]));

  assert.deepEqual([...documentContext.registered.keys()], ['search']);
  assert.equal(navigatorContext.registered.size, 0);
  unregister();
});

test('falls back to navigator.modelContext when document has no WebMCP API', async () => {
  const navigatorContext = fakeModelContext();
  setGlobal('document', {});
  setGlobal('navigator', { modelContext: navigatorContext });

  const unregister = await registerWebMcpTools(sourceOf([SEARCH]));

  assert.deepEqual([...navigatorContext.registered.keys()], ['search']);
  unregister();
});

test('does nothing in a browser with neither WebMCP object', async () => {
  setGlobal('document', {});
  setGlobal('navigator', {});
  const source = sourceOf([SEARCH]);

  const unregister = await registerWebMcpTools(source);

  assert.equal(source.listed, 0);
  unregister();
  unregister();
});

test('a registered tool calls the source with the WebMCP arguments', async () => {
  const context = fakeModelContext();
  setGlobal('document', { modelContext: context });
  setGlobal('navigator', {});
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const unregister = await registerWebMcpTools(sourceOf([SEARCH], async (name, args) => {
    calls.push({ name, args });
    return 'found';
  }));

  const result = await context.registered.get('search')!.execute({ q: 'dune' });

  assert.deepEqual(calls, [{ name: 'search', args: { q: 'dune' } }]);
  assert.equal(result, 'found');
  unregister();
});

test('forwards the WebMCP execution signal to callTool', async () => {
  const context = fakeModelContext();
  setGlobal('document', { modelContext: context });
  setGlobal('navigator', {});
  const received: (AbortSignal | undefined)[] = [];
  const unregister = await registerWebMcpTools(sourceOf([SEARCH], async (_name, _args, options?: ToolCallOptions) => {
    received.push(options?.signal);
    return 'ok';
  }));
  const execution = new AbortController();

  await context.registered.get('search')!.execute({}, { signal: execution.signal });

  assert.equal(received[0], execution.signal);
  unregister();
});

test('registers name, description, input schema and readOnlyHint without mutating the definition', async () => {
  const context = fakeModelContext();
  setGlobal('document', { modelContext: context });
  setGlobal('navigator', {});
  const tools = [SEARCH, ORDER];
  const snapshot = structuredClone(tools);

  const unregister = await registerWebMcpTools(sourceOf(tools));
  const search = context.registered.get('search')!;
  const order = context.registered.get('order')!;

  assert.equal(search.name, 'search');
  assert.equal(search.description, 'Finds books');
  assert.deepEqual(search.inputSchema, SEARCH.inputSchema);
  assert.deepEqual(search.annotations, { readOnlyHint: true });
  assert.equal(order.annotations, undefined);
  assert.deepEqual(tools, snapshot);
  unregister();
});

test('a source execution failure rejects or returns the tool error the source gave', async () => {
  const context = fakeModelContext();
  setGlobal('document', { modelContext: context });
  setGlobal('navigator', {});
  const parts: ToolResultPart[] = [
    { type: 'text', text: 'Cover' },
    { type: 'image', url: 'https://shop.example/cover.png' },
  ];
  const unregister = await registerWebMcpTools(sourceOf(
    [
      SEARCH,
      { name: 'cover', description: 'A cover', inputSchema: { type: 'object' } },
      { name: 'missing', description: 'Missing', inputSchema: { type: 'object' } },
      { name: 'broken', description: 'Broken', inputSchema: { type: 'object' } },
    ],
    async (name) => {
      if (name === 'cover') {
        return parts;
      }
      if (name === 'missing') {
        return toolError('Book not found');
      }
      throw new Error('Network down');
    },
  ));

  assert.deepEqual(await context.registered.get('cover')!.execute({}), parts);
  assert.equal(await context.registered.get('missing')!.execute({}), 'Tool error: Book not found');
  await assert.rejects(() => context.registered.get('broken')!.execute({}), /Network down/);
  unregister();
});

test('a synchronous registerTool throw waits for a pending registration, then rolls it back', async () => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const syncError = new Error('sync refused');
  const registered = new Map<string, RegisteredTool>();
  const context = {
    registered,
    registerTool(tool: RegisteredTool, options?: { signal?: AbortSignal }) {
      if (tool.name === 'order') {
        throw syncError;
      }
      started.resolve();
      return release.promise.then(() => {
        registered.set(tool.name, tool);
        options?.signal?.addEventListener('abort', () => {
          registered.delete(tool.name);
        }, { once: true });
      });
    },
  };
  setGlobal('document', { modelContext: context });
  setGlobal('navigator', {});

  let settled = false;
  const pending = registerWebMcpTools(sourceOf([SEARCH, ORDER]));
  pending.then(() => {
    settled = true;
  }, () => {
    settled = true;
  });
  await started.promise;
  await Promise.resolve();
  await Promise.resolve();

  assert.equal(settled, false);
  assert.equal(registered.size, 0);

  release.resolve();
  await assert.rejects(pending, (error: unknown) => error === syncError);
  assert.equal(registered.size, 0);
});

test('a registration that fails waits for the others, then unregisters them', async () => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const context = fakeModelContext(async (name) => {
    if (name === 'search') {
      started.resolve();
      await release.promise;
      return;
    }
    throw new Error('refused');
  });
  setGlobal('document', { modelContext: context });
  setGlobal('navigator', {});

  const pending = registerWebMcpTools(sourceOf([SEARCH, ORDER]));
  await started.promise;
  release.resolve();

  await assert.rejects(pending, /refused/);
  assert.equal(context.registered.size, 0);
});

test('unregister aborts the registration and is safe to call more than once', async () => {
  const context = fakeModelContext();
  context.registered.set('existing', {
    name: 'existing',
    description: 'Already there',
    inputSchema: {},
    execute: async () => 'stay',
  });
  setGlobal('document', { modelContext: context });
  setGlobal('navigator', {});

  const unregister = await registerWebMcpTools(sourceOf([SEARCH]));
  assert.deepEqual([...context.registered.keys()].toSorted(), ['existing', 'search']);

  unregister();
  unregister();
  assert.deepEqual([...context.registered.keys()], ['existing']);
});

test('one lifecycle registers and unregisters every tool of the source', async () => {
  const context = fakeModelContext();
  setGlobal('document', { modelContext: context });
  setGlobal('navigator', {});

  const unregister = await registerWebMcpTools(sourceOf([SEARCH, ORDER]));
  assert.deepEqual([...context.registered.keys()].toSorted(), ['order', 'search']);

  unregister();
  assert.equal(context.registered.size, 0);
});
