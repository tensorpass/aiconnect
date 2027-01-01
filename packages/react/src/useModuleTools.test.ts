// A module given `mcp` leaves the session its server made for the earlier login once the site gives another `visitor`
// (modules/parts/useModuleTools.ts), read from the hook on a stand-in of React and of the MCP client. The last test
// renders the module's chat on the server, with the hook replaced by one that keeps what the chat gives it.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AiConnect } from '@tensorpass/aiconnect';
import type { ToolSource } from '@tensorpass/aiconnect';

// The hook's memos and refs, in order, which each render reads again from the first, and the effects of a render.
const hook = {
  values: [] as unknown[], cursor: 0, effects: [] as (() => void)[], loginChanges: 0, given: null as unknown,
};
Object.assign(globalThis, { moduleToolsHook: hook });

const reactStandIn = `
const hook = globalThis.moduleToolsHook;
const changed = (before, next) => !before || next.some((value, index) => !Object.is(value, before[index]));
export function useMemo(make, deps) {
  const index = hook.cursor++;
  if (changed(hook.values[index]?.deps, deps)) hook.values[index] = { deps, value: make() };
  return hook.values[index].value;
}
export function useRef(initial) {
  const index = hook.cursor++;
  return hook.values[index] ??= { current: initial };
}
export function useLayoutEffect(effect, deps) {
  const index = hook.cursor++;
  if (changed(hook.values[index], deps)) hook.effects.push(effect);
  hook.values[index] = deps;
}
`;
const mcpStandIn = `
export const loadMcp = async () => ({ McpToolSource: class {
  listTools = async () => [];
  authorizationChanged() { globalThis.moduleToolsHook.loginChanges += 1; }
} });
`;
const keptProps = 'export function useModuleTools(props) { globalThis.moduleToolsHook.given = props; }';
const standInOf = (specifier: string, parent = ''): string | undefined => {
  if (parent.endsWith('/useModuleTools.ts') && specifier === 'react') {
    return reactStandIn;
  }
  if (parent.endsWith('/mcpTools.ts') && specifier === './mcpModule.ts') {
    return mcpStandIn;
  }
  return parent.endsWith('/useModuleChat.ts') && specifier === './useModuleTools.ts' ? keptProps : undefined;
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    const standIn = standInOf(specifier, context.parentURL);
    return standIn
      ? { url: `data:text/javascript,${encodeURIComponent(standIn)}`, shortCircuit: true }
      : nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (!url.endsWith('.tsx')) {
      return nextLoad(url, context);
    }
    const jsx = readFileSync(fileURLToPath(url), 'utf8');
    const { code } = transformSync(jsx, { loader: 'tsx', jsx: 'automatic', format: 'esm' });
    return { format: 'module', source: code, shortCircuit: true };
  },
});
const { useModuleTools } = await import('./modules/parts/useModuleTools.ts');
const { useModuleChat } = await import('./modules/parts/useModuleChat.ts');
const { AiConnectProvider } = await import('./AiConnectProvider.tsx');

function startRender(): void {
  hook.cursor = 0;
}

// Renders the hook with these props and runs its effects, as React does.
function useRendered(props: Parameters<typeof useModuleTools>[0]): ToolSource | undefined {
  startRender();
  const tools = useModuleTools(props);
  hook.effects.splice(0).forEach((effect) => effect());
  return tools;
}

const settled = () => new Promise((resolve) => setImmediate(resolve));

test('a module tells its MCP client of each change of visitor, and of nothing else', async () => {
  const tools = useRendered({ mcp: '/api/mcp', visitor: null })!;
  await tools.listTools();
  assert.equal(useRendered({ mcp: '/api/mcp', visitor: null }), tools);
  await settled();
  assert.equal(hook.loginChanges, 0);
  assert.equal(useRendered({ mcp: '/api/mcp', visitor: 'alice' }), tools);
  await settled();
  assert.equal(hook.loginChanges, 1);
  useRendered({ mcp: '/api/mcp', visitor: null });
  useRendered({ mcp: '/api/mcp', visitor: 'bob' });
  await settled();
  assert.equal(hook.loginChanges, 3);
});

test('the chat of a module gives the hook its MCP address and its visitor', () => {
  function Chat() {
    useModuleChat({ system: 'You are the shop.', mcp: '/api/mcp', visitor: 'alice', variant: 'panel' });
    return null;
  }
  renderToStaticMarkup(createElement(AiConnectProvider, { client: new AiConnect({}), children: createElement(Chat) }));
  const { mcp, visitor } = hook.given as { mcp?: string; visitor?: string };
  assert.deepEqual({ mcp, visitor }, { mcp: '/api/mcp', visitor: 'alice' });
});
