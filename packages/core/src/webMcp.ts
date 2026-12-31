// Registers a site's tools with the browser's own agent through WebMCP (document.modelContext), so the agent can call
// them with the same calls the chat makes. It is a no-op in a browser with no WebMCP, and it returns the function that
// removes every tool it registered. See https://github.com/webmachinelearning/webmcp.

import type { ToolDefinition, ToolResultPart, ToolSource } from './types.ts';

// The part of WebMCP this file uses: registration with an options object whose signal removes the tool.
export interface WebMcpContext {
  registerTool(
    tool: WebMcpTool,
    options?: { signal?: AbortSignal },
  ): Promise<unknown> | unknown;
}

export interface WebMcpTool {
  name: string;
  description: string;
  inputSchema: ToolDefinition['inputSchema'];
  annotations?: { readOnlyHint?: boolean };
  execute(input: Record<string, unknown>, options: { signal?: AbortSignal }): Promise<string>;
}

// Finds the WebMCP object of this page: `document.modelContext`, then the `navigator.modelContext` that Chrome used
// before version 150. Neither means the browser has no WebMCP.
export function webMcpContext(scope: { document?: unknown; navigator?: unknown } = globalThis): WebMcpContext | null {
  const fromDocument = (scope.document as { modelContext?: WebMcpContext } | undefined)?.modelContext;
  if (fromDocument) {return fromDocument;}
  const fromNavigator = (scope.navigator as { modelContext?: WebMcpContext } | undefined)?.modelContext;
  return fromNavigator ?? null;
}

// The text an answer gives the browser's agent: a string as it is, or the text parts of a result in order. An image
// part has no text to give, so it is left out.
export function webMcpResultText(result: string | ToolResultPart[]): string {
  if (typeof result === 'string') {return result;}
  return result
    .filter((part): part is Extract<ToolResultPart, { type: 'text' }> => part.type === 'text')
    .map((part) => part.text)
    .join('\n');
}

// Registers each tool of `source` through WebMCP. Each tool's `execute` runs the source's `callTool` in this page, with
// the agent's input as the arguments. The returned function removes every tool this call registered.
export async function registerWebMcpTools(
  source: ToolSource,
  context: WebMcpContext | null = webMcpContext(),
): Promise<() => void> {
  if (!context) {return () => {};}
  const tools = await source.listTools();
  const controller = new AbortController();
  for (const definition of tools) {
    await context.registerTool(webMcpTool(source, definition), { signal: controller.signal });
  }
  return () => controller.abort();
}

// The WebMCP tool for one definition. A read only hint carries over; the other hints the server gives do not.
function webMcpTool(source: ToolSource, definition: ToolDefinition): WebMcpTool {
  const tool: WebMcpTool = {
    name: definition.name,
    description: definition.description,
    inputSchema: definition.inputSchema,
    async execute(input, { signal }) {
      const result = await source.callTool(definition.name, input, { signal });
      return webMcpResultText(result);
    },
  };
  if (definition.annotations?.readOnlyHint === true) {tool.annotations = { readOnlyHint: true };}
  return tool;
}
