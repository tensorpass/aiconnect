// A tool call to a server of the 2025-11-25 revision that runs tools as tasks (taskShapes.ts): the server says so in
// its `tasks.requests.tools.call` capability, and each tool whether it may (`optional`) or must (`required`) run as one
// in `execution.taskSupport`. The client asks for a task with the call's `task` field, and the server answers with the
// task in place of the result. The result then comes through `tasks/result`, one request the server answers once the
// task ended. That request is not bound by the client's 60 seconds, since the task works on with no word sent: it
// lasts as long as the server keeps the task, from the moment the client received it. When a proxy, gateway or network
// cuts that answer before a JSON-RPC reply arrives, the client asks for the same `taskId` again on the existing
// session, with bounded backoff capped by the remaining time to live, without resending `tools/call`. An error of
// `tasks/result` is the tool's failure only when the task failed: the client reads the task once, and a task the
// server no longer knows, as a server with sessions forgets the tasks of a session that ended, leaves the outcome
// unknown. The visitor's Stop sends `tasks/cancel`.

import { ProtocolError } from '@modelcontextprotocol/client';
import type {
  Client, JSONRPCMessage, RequestOptions, StandardSchemaV1, Transport,
} from '@modelcontextprotocol/client';
import { eitherSignal } from '../eitherSignal.ts';
import { neverAnswered } from '../neverAnswered.ts';
import { pause } from './taskPolling.ts';
import { createdLegacyTask, isCallToolResult, readTask, stoppedByVisitor } from './taskShapes.ts';
import type { CallOutcome, TaskState, ToolCallParams } from './taskShapes.ts';

// The longest delay a timer of the browser or Node takes, about 24.8 days. A task kept with no time to live is
// awaited that long, which the visitor's Stop or the page's end comes well before.
const LONGEST_WAIT_MS = 2_147_483_647;

// The delays before each retry of `tasks/result` after a lost answer, matching modernTasks.ts.
const RETRY_DELAYS_MS = [250, 500, 1_000, 2_000, 4_000, 8_000];

interface StreamEndDispatcher {
  original: Transport['send'];
  watchers: Map<string, Set<() => void>>;
}

const dispatchers = new WeakMap<Transport, StreamEndDispatcher>();

function taskResultId(message: JSONRPCMessage): string | null {
  if (!('method' in message) || message.method !== 'tasks/result') {
    return null;
  }
  const taskId = (message.params as { taskId?: unknown } | undefined)?.taskId;
  return typeof taskId === 'string' ? taskId : null;
}

function takeWatcher(watchers: Map<string, Set<() => void>>, message: JSONRPCMessage): (() => void) | null {
  const taskId = taskResultId(message);
  if (taskId === null) {
    return null;
  }
  const set = watchers.get(taskId);
  const hook = set?.values().next().value;
  if (!hook || !set) {
    return null;
  }
  set.delete(hook);
  if (set.size === 0) {
    watchers.delete(taskId);
  }
  return hook;
}

// `Client.request` does not forward `onRequestStreamEnd` to `transport.send` (typescript-sdk#2739), so a cut SSE
// response leaves the promise pending until its timeout. Wrapping `send` on the existing transport injects the
// callback for this `tasks/result` while keeping the transport's session intact.
function watchStreamEnd(client: Client, taskId: string, onEnd: () => void): () => void {
  const transport = client.transport;
  if (!transport) {
    return () => {};
  }
  let dispatcher = dispatchers.get(transport);
  if (!dispatcher) {
    const original = transport.send;
    const watchers = new Map<string, Set<() => void>>();
    dispatcher = { original, watchers };
    dispatchers.set(transport, dispatcher);
    transport.send = (message, options) => {
      const hook = takeWatcher(watchers, message);
      if (!hook) {
        return original.call(transport, message, options);
      }
      const previous = options?.onRequestStreamEnd;
      const onRequestStreamEnd = () => {
        previous?.();
        hook();
      };
      return original.call(transport, message, { ...options, onRequestStreamEnd });
    };
  }
  let set = dispatcher.watchers.get(taskId);
  if (!set) {
    set = new Set();
    dispatcher.watchers.set(taskId, set);
  }
  set.add(onEnd);
  return () => {
    const current = dispatcher.watchers.get(taskId);
    if (current) {
      current.delete(onEnd);
      if (current.size === 0) {
        dispatcher.watchers.delete(taskId);
      }
    }
    if (dispatcher.watchers.size === 0 && dispatchers.get(transport) === dispatcher) {
      transport.send = dispatcher.original;
      dispatchers.delete(transport);
    }
  };
}

function remainingMs(deadline: number | null): number {
  return deadline === null ? LONGEST_WAIT_MS : Math.min(LONGEST_WAIT_MS, deadline - Date.now());
}

function abortIfCallerStopped(client: Client, taskId: string, signal: AbortSignal | undefined, error: unknown): void {
  if (!signal?.aborted) {
    return;
  }
  if (stoppedByVisitor(signal)) {
    cancelLegacyTask(client, taskId);
  }
  throw error;
}

// One `tasks/result` attempt: returns the outcome, or `'lost'` when the network, gateway or SSE stream cut the answer.
async function requestResult(client: Client, taskId: string, timeout: number,
  signal: AbortSignal | undefined): Promise<CallOutcome | 'lost'> {
  const streamCut = new AbortController();
  let settled = false;
  const unwatch = watchStreamEnd(client, taskId, () => {
    if (!settled) {
      streamCut.abort(new Error('tasks/result stream ended before answer'));
    }
  });
  try {
    const options: RequestOptions = { signal: eitherSignal(signal, streamCut.signal), timeout };
    const result = await client.request({ method: 'tasks/result', params: { taskId } }, ANY_RESULT, options);
    return isCallToolResult(result) ? { result } : null;
  } catch (error) {
    abortIfCallerStopped(client, taskId, signal, error);
    if (error instanceof ProtocolError) {
      return failureOf(client, taskId, error);
    }
    return streamCut.signal.aborted || neverAnswered(error) ? 'lost' : null;
  } finally {
    settled = true;
    unwatch();
  }
}

// A result the client takes as the server sent it, the task or the tool's own result, which the functions of
// taskShapes.ts then read.
const ANY_RESULT: StandardSchemaV1<unknown, Record<string, unknown>> = {
  '~standard': {
    version: 1,
    vendor: 'aiconnect',
    validate: (value) => (typeof value === 'object' && value !== null
      ? { value: value as Record<string, unknown> }
      : { issues: [{ message: 'Expected an object' }] }),
  },
};

// Whether the server runs `tool` as a task when the client asks: its capability, and the tool's own support.
export function runsAsTask(client: Client, support: string | undefined): boolean {
  const tasks = client.getServerCapabilities()?.tasks as { requests?: { tools?: { call?: unknown } } } | undefined;
  return tasks?.requests?.tools?.call !== undefined && (support === 'optional' || support === 'required');
}

function cancelLegacyTask(client: Client, taskId: string): void {
  client.request({ method: 'tasks/cancel', params: { taskId } }, ANY_RESULT).catch(() => {});
}

// What an error of `tasks/result` means: the failure of a task the server says failed, or an unknown outcome.
async function failureOf(client: Client, taskId: string, error: ProtocolError): Promise<CallOutcome> {
  try {
    const task = readTask(await client.request({ method: 'tasks/get', params: { taskId } }, ANY_RESULT));
    return task?.status === 'failed' ? { error: error.message } : null;
  } catch {
    return null;
  }
}

// The result of the task, as `tasks/result` gives it, or the outcome of a task that failed or that the server no
// longer knows. A lost answer (cut SSE stream, reset socket, or gateway 5xx) retries `tasks/result` for the same
// `taskId` with bounded backoff capped by the task's remaining time to live. Exhausting retries or time to live leaves
// the outcome unknown (null), since the task may have acted. The visitor's Stop cancels the task, and a page that
// leaves stops waiting.
export async function legacyResult(client: Client, task: TaskState,
  signal: AbortSignal | undefined): Promise<CallOutcome> {
  const deadline = task.ttlMs === null ? null : Date.now() + task.ttlMs;
  const waitSignal = signal ?? new AbortController().signal;
  for (let attempt = 0; ; attempt += 1) {
    const remaining = remainingMs(deadline);
    if (attempt > 0 && remaining <= 0) {
      return null;
    }
    const outcome = await requestResult(client, task.taskId, Math.max(0, remaining), signal);
    if (outcome !== 'lost') {
      return outcome;
    }
    if (attempt >= RETRY_DELAYS_MS.length) {
      return null;
    }
    const left = remainingMs(deadline);
    if (left <= 0) {
      return null;
    }
    try {
      await pause(Math.min(RETRY_DELAYS_MS[attempt], left), waitSignal);
    } catch (error) {
      abortIfCallerStopped(client, task.taskId, signal, error);
      return null;
    }
  }
}

// Sends the call with a request for a task. The server answers with the task, or with the result at once.
export async function startTask(client: Client, params: ToolCallParams,
  options: RequestOptions): Promise<{ task: TaskState } | CallOutcome> {
  const answer = await client.request({ method: 'tools/call', params: { ...params, task: {} } }, ANY_RESULT, options);
  const task = createdLegacyTask(answer);
  if (task) {
    return { task };
  }
  return isCallToolResult(answer) ? { result: answer } : null;
}
