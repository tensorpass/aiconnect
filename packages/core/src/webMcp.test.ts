import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { registerToolsToWebMcp, resolveModelContext } from './webMcp.ts';
import type { ToolDefinition, ToolSource } from './types.ts';

type RegisteredTool = {
  execute: (args: Record<string, unknown>) => Promise<unknown>;
};

const sampleTools: ToolDefinition[] = [
  {
    name: 'lookup_order',
    description: 'Lookup order status',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } } },
    annotations: { readOnlyHint: true },
  },
];

function createMockSource() {
  const called: Array<{ name: string; args: Record<string, unknown> }> = [];
  const source: ToolSource = {
    listTools: async () => sampleTools,
    callTool: async (name: string, args: Record<string, unknown>) => {
      called.push({ name, args });
      return JSON.stringify({ ok: true, args });
    },
  };
  return { source, called };
}

function setContext(
  target: 'document' | 'navigator',
  registerTool: (tool: RegisteredTool) => () => void,
) {
  Object.defineProperty(globalThis, target, {
    value: { modelContext: { registerTool } },
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  delete (globalThis as { document?: unknown }).document;
  delete (globalThis as { navigator?: unknown }).navigator;
});

describe('webMcp', () => {
  it('returns null and no-ops when modelContext is missing', async () => {
    assert.equal(resolveModelContext(), null);
    const { source } = createMockSource();
    const dispose = await registerToolsToWebMcp(source);
    assert.doesNotThrow(() => dispose());
  });

  it('prefers document.modelContext over navigator.modelContext', async () => {
    let docCalls = 0;
    let navCalls = 0;

    setContext('document', () => {
      docCalls += 1;
      return () => {};
    });
    setContext('navigator', () => {
      navCalls += 1;
      return () => {};
    });

    const { source } = createMockSource();
    await registerToolsToWebMcp(source);
    assert.equal(docCalls, 1);
    assert.equal(navCalls, 0);
  });

  it('falls back to navigator.modelContext', async () => {
    let navCalls = 0;

    setContext('navigator', () => {
      navCalls += 1;
      return () => {};
    });

    const { source } = createMockSource();
    await registerToolsToWebMcp(source);
    assert.equal(navCalls, 1);
  });

  it('runs guards, approval, tool call, and cleanup on dispose', async () => {
    let registered: RegisteredTool | undefined;
    let unregistered = 0;

    setContext('document', (tool) => {
      registered = tool;
      return () => {
        unregistered += 1;
      };
    });

    const { source, called } = createMockSource();
    let approvalCalled = false;

    const dispose = await registerToolsToWebMcp(source, {
      guards: {
        onBeforeExecute: async (_name: string, args: Record<string, unknown>) => ({
          ...args,
          guarded: true,
        }),
        onAfterExecute: async (_name: string, res: unknown) => `${String(res)}|audited`,
      },
      requestApproval: async () => {
        approvalCalled = true;
        return true;
      },
    });

    if (!registered) {
      throw new Error('Expected registered to be defined');
    }

    const result = await registered.execute({ id: 'INV-1' });
    assert.equal(approvalCalled, true);
    assert.deepEqual(called, [
      { name: 'lookup_order', args: { id: 'INV-1', guarded: true } },
    ]);
    assert.equal(
      result,
      '{"ok":true,"args":{"id":"INV-1","guarded":true}}|audited',
    );

    dispose();
    assert.equal(unregistered, 1);
  });
    it('refuses a call after the registration is disposed', async () => {
    let registered: RegisteredTool | undefined;
    setContext('document', (tool) => {
      registered = tool;
      return () => {};
    });

    const { source, called } = createMockSource();
    const dispose = await registerToolsToWebMcp(source);
    dispose();

    if (!registered) {
      throw new Error('Expected registered to be defined');
    }
    await assert.rejects(() => registered!.execute({ id: 'INV-2' }), /sudah tidak terdaftar/);
    assert.equal(called.length, 0);
  });

  it('refuses to run a tool registered from a definition list', async () => {
    let registered: RegisteredTool | undefined;
    setContext('document', (tool) => {
      registered = tool;
      return () => {};
    });

    await registerToolsToWebMcp(sampleTools);

    if (!registered) {
      throw new Error('Expected registered to be defined');
    }
    await assert.rejects(() => registered!.execute({ id: 'INV-3' }), /tidak punya sumber/);
  });

   it('cleans up earlier tools when a later registration fails', async () => {
    const unregistered: string[] = [];
    let calls = 0;
    setContext('document', () => {
      calls += 1;
      const id = calls; // disimpan sekarang, bukan dibaca nanti
      if (id === 2) throw new Error('registration rejected');
      return () => {
        unregistered.push(`call-${id}`);
      };
    });

    const twoTools: ToolDefinition[] = [
      ...sampleTools,
      { name: 'cancel_order', description: 'Cancel order', inputSchema: { type: 'object' } },
    ];

    await assert.rejects(() => registerToolsToWebMcp(twoTools), /registration rejected/);
    assert.deepEqual(unregistered, ['call-1']);
  });
    it('calls unregisterTool when registerTool returns a promise', async () => {
    const removed: string[] = [];
    Object.defineProperty(globalThis, 'document', {
      value: {
        modelContext: {
          registerTool: async () => undefined,
          unregisterTool: (name: string) => { removed.push(name); },
        },
      },
      configurable: true,
      writable: true,
    });

    const dispose = await registerToolsToWebMcp(sampleTools);
    dispose();
    assert.deepEqual(removed, ['lookup_order']);
  });
});
