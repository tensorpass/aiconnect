// The tools of a module given the address of the site's MCP server (`mcp`), as a tool source that loads the MCP client
// only once it needs it: at the first question, or when the page takes back a conversation that holds a call whose
// task the tab recorded. A page whose visitor asks nothing, and that takes no such call back, never downloads the MCP
// client and its schema library.

import { hasMcpTask } from '@tensorpass/aiconnect';
import type { ToolSource } from '@tensorpass/aiconnect';
import type { McpToolSource } from '@tensorpass/aiconnect/mcp';
import { INTERRUPTED_RESULT } from '../../interruptedCalls.ts';
import { loadMcp } from './mcpModule.ts';

// The part of the MCP client's module that this file reads.
type McpClientModule = Pick<typeof import('@tensorpass/aiconnect/mcp'), 'McpToolSource'>;

// Makes the tool source of the MCP server at `url`. It runs as the module renders, on the server too, so it reads no
// address and loads nothing by itself.
// Input: `url`, the server's address as the site gave it, absolute or relative to the page; and `load`, which loads the
// MCP client and which a test replaces to count or hold the loads.
// Output: a `ToolSource` whose methods share one `McpToolSource`, with that source's `authorizationChanged`.
export function mcpTools(url: string,
  load: () => Promise<McpClientModule> = loadMcp): ToolSource & Pick<McpToolSource, 'authorizationChanged'> {
  // The source once the client loaded, which `resume` reads without waiting, and the load that gives it.
  let source: McpToolSource | null = null;
  let loading: Promise<McpToolSource> | null = null;

  // Gives the one source of this module, loading the client the first time.
  // Input: none. Output: a promise of the source, shared by the calls made while it loads. It rejects when the load
  // fails, and that load is forgotten, so the next call loads the client again.
  const connected = (): Promise<McpToolSource> => {
    loading ??= load().then((client) => {
      source = new client.McpToolSource(url);
      return source;
    }).catch((error: unknown) => {
      loading = null;
      throw error;
    });
    return loading;
  };

  return {
    listTools: async (options) => (await connected()).listTools(options),
    callTool: async (name, args, options) => (await connected()).callTool(name, args, options),

    // Says the visitor signed in or out on the site (mcpToolSource.ts). A client not asked for yet has no session to
    // leave, so this loads nothing.
    authorizationChanged: () => void loading?.then((loaded) => loaded.authorizationChanged(), () => {}),

    // Resumes a call an earlier run left without a result, as `ToolSource.resume` defines it.
    // Input: the tool's name, the call's id, and the options of the wait, whose `conversationId` names the call's
    // conversation. Output: null at once when nothing holds a task for the call, or a promise of the call's result.
    //
    // The conversation loop must read that null synchronously, and the client may not be loaded yet, so there are two
    // ways to know whether a task is held:
    // 1. Once the client loaded, its source answers. It alone knows a task it keeps in memory, as where the browser
    //    blocks the tab's storage.
    // 2. Before that, the tab's own record answers (`hasMcpTask`), and the client loads only when it names a task.
    //
    // The options go to the source as they are, an aborted signal included: after the visitor's Stop the source still
    // has to connect, to cancel the task on the server. The record may also go while the client loads, as when New chat
    // forgets the conversation or another chat of the page sees the task end. The source then holds nothing, and it is
    // too late for null, so the call reads as interrupted, as the loop would have made it. So does a call whose client
    // fails to load, unless it was stopped: its task had started, so the tool may have acted.
    resume: (name, callId, options = {}) => {
      if (source) {
        return source.resume(name, callId, options);
      }
      const { conversationId } = options;
      if (conversationId === undefined || !hasMcpTask(url, { callId, conversationId })) {
        return null;
      }
      return connected().then((loaded) => loaded.resume(name, callId, options) ?? INTERRUPTED_RESULT,
        (error: unknown) => {
          if (options.signal?.aborted) {
            throw error;
          }
          return INTERRUPTED_RESULT;
        });
    },
  };
}
