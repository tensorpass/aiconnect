// Registers a site's tools with the browser's WebMCP API, so the browser's agent can call the same
// `ToolSource` the chat uses. A page registers on `document.modelContext`, or on the older
// `navigator.modelContext` that Chrome used before version 150. A browser with neither gets no
// registration and no error. A WebMCP call runs `callTool` on the source: the chat's guards and
// approval stay on the conversation loop, which this adapter does not enter.

import { isArgumentObject } from './toolArguments.ts';
import type { JsonSchema, ToolDefinition, ToolResultPart, ToolSource } from './types.ts';

// The browser object this adapter registers on. Chrome has removed a tool by aborting the signal
// given at registration since version 148, and `registerTool` has returned a promise since 151.
interface ModelContext {
  registerTool(tool: WebMcpTool, options: { signal: AbortSignal }): Promise<void> | void;
}

interface WebMcpExecuteOptions {
  signal?: AbortSignal;
}

// A tool as WebMCP registers it. The fields are copied from a `ToolDefinition`, so the source's own
// objects stay as `listTools` returned them.
interface WebMcpTool {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  annotations?: { readOnlyHint: boolean };
  execute(input: Record<string, unknown>, options?: WebMcpExecuteOptions): Promise<string | ToolResultPart[]>;
}

function isModelContext(value: unknown): value is ModelContext {
  return typeof value === 'object' && value !== null
    && 'registerTool' in value && typeof value.registerTool === 'function';
}

function contextOf(owner: unknown): ModelContext | null {
  if (typeof owner !== 'object' || owner === null || !('modelContext' in owner)) {
    return null;
  }
  return isModelContext(owner.modelContext) ? owner.modelContext : null;
}

// `document` first, then the older `navigator` object. An object without `registerTool` is not the API.
function browserModelContext(): ModelContext | null {
  const fromDocument = typeof document === 'undefined' ? null : contextOf(document);
  return fromDocument ?? (typeof navigator === 'undefined' ? null : contextOf(navigator));
}

function unregisterNothing(): void {}

async function executeTool(
  source: ToolSource,
  name: string,
  input: unknown,
  options?: WebMcpExecuteOptions,
): Promise<string | ToolResultPart[]> {
  // WebMCP may omit the input. A tool takes its arguments by name, as the conversation loop requires.
  const args = input ?? {};
  if (!isArgumentObject(args)) {
    throw new TypeError('WebMCP tool arguments are not a JSON object');
  }
  const signal = options?.signal;
  // The source's result is already JSON: a string, including a `Tool error:` failure, or its parts.
  // A thrown call stays thrown, so a registration failure is not rewritten as a tool result.
  return source.callTool(name, args, signal ? { signal } : undefined);
}

// A new object, so registering never writes onto the definition `listTools` returned.
function webMcpTool(tool: ToolDefinition, source: ToolSource): WebMcpTool {
  const registered: WebMcpTool = {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    execute: (input, options) => executeTool(source, tool.name, input, options),
  };
  const readOnlyHint = tool.annotations?.readOnlyHint;
  if (readOnlyHint !== undefined) {
    registered.annotations = { readOnlyHint };
  }
  return registered;
}

// Every started `registerTool` settles before a failure is reported, so a later abort still reaches
// a registration that was in flight.
async function registerTools(
  context: ModelContext,
  tools: ToolDefinition[],
  source: ToolSource,
  signal: AbortSignal,
): Promise<void> {
  // `Promise.resolve(registerTool())` would run `registerTool` before `allSettled`, so a synchronous
  // throw would skip the registrations already started. Deferring the call keeps them concurrent.
  const outcomes = await Promise.allSettled(
    tools.map((tool) => Promise.resolve().then(() => context.registerTool(webMcpTool(tool, source), { signal }))),
  );
  const failed = outcomes.find((outcome) => outcome.status === 'rejected');
  if (failed?.status === 'rejected') {
    throw failed.reason;
  }
}

// Registers every tool of `source` with the browser and returns the function that unregisters those
// tools. The function is safe to call more than once. A browser without WebMCP registers nothing.
export async function registerWebMcpTools(source: ToolSource): Promise<() => void> {
  const context = browserModelContext();
  if (!context) {
    return unregisterNothing;
  }
  const tools = await source.listTools();
  const registration = new AbortController();
  try {
    await registerTools(context, tools, source, registration.signal);
  } catch (error) {
    registration.abort();
    throw error;
  }
  return () => {
    registration.abort();
  };
}
