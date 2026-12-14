// A site's tool that runs for minutes (mcpToolSource.ts): a server that sends progress keeps its call open past the
// client's 60 seconds, with no total limit, and a call that hears nothing for 60 seconds is cancelled on the server
// and reads to the model as interrupted with an unknown outcome. The client's clock is Node's mocked setTimeout, so
// minutes pass at once while the requests travel over real HTTP to a server of the 2026-07-28 revision. Against a
// server of the 2025 revisions the mocked clock stalls the client's event stream, so the same calls ran there on the
// real clock, in the end to end run the pull request of this change reports.

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mock, test } from 'node:test';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { McpServer as ModernMcpServer, createMcpHandler } from '@modelcontextprotocol/server';
import { McpToolSource } from './mcpToolSource.ts';
import { INTERRUPTED_RESULT } from './toolError.ts';
import { runConversation } from './toolLoop.ts';
import type { ChatRequest, ChatResponse, ProviderSession } from './types.ts';

const SECOND = 1_000;

// What a running call of the tool `report` offers the test: the progress token the client sent, a way to send
// progress with that token, the signal the server aborts when the client cancels, and the call's end.
interface RunningReport {
  token: string | number | undefined;
  progress: (step: number) => Promise<void>;
  signal: AbortSignal;
  finish: (text: string) => void;
}

// The tool `report` that runs until the test finishes it, counting its runs.
interface ReportServer {
  http: Server;
  running: Promise<RunningReport>;
  runs: () => number;
}

interface ReportContext {
  token: string | number | undefined;
  notify: (step: number) => Promise<void>;
  signal: AbortSignal;
}

function reportTool() {
  const running = Promise.withResolvers<RunningReport>();
  let runs = 0;
  const run = async ({ token, notify, signal }: ReportContext) => {
    runs += 1;
    const finished = Promise.withResolvers<string>();
    running.resolve({ token, progress: notify, signal, finish: finished.resolve });
    return { content: [{ type: 'text' as const, text: await finished.promise }] };
  };
  return { run, running: running.promise, runs: () => runs };
}

function progressParams(token: string | number | undefined, step: number) {
  return { progressToken: token ?? '', progress: step, total: 9, message: `Step ${step} of 9` };
}

// A server of the 2026-07-28 revision, as Mastra's `MCPServer` serves its tools.
function modernReportServer(): ReportServer {
  const tool = reportTool();
  const handler = createMcpHandler(() => {
    const server = new ModernMcpServer({ name: 'reports', version: '1.0.0' });
    server.registerTool('report', { description: 'Build the yearly report' }, (ctx) => {
      const token = ctx.mcpReq._meta?.progressToken;
      const notify = (step: number) => ctx.mcpReq.notify({
        method: 'notifications/progress', params: progressParams(token, step),
      });
      return tool.run({ token, notify, signal: ctx.mcpReq.signal });
    });
    return server;
  });
  return { http: createServer(toNodeHandler(handler)), running: tool.running, runs: tool.runs };
}

async function listening(http: Server, context: { after: (fn: () => void) => void }): Promise<string> {
  http.listen(0, '127.0.0.1');
  context.after(() => {
    http.closeAllConnections();
    http.close();
  });
  await once(http, 'listening');
  return `http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`;
}

// The source, connected before the clock is mocked, so only the call's own limit runs on the mocked clock.
async function connectedSource(server: ReportServer, context: { after: (fn: () => void) => void }) {
  const source = new McpToolSource(await listening(server.http, context));
  await source.listTools();
  mock.timers.enable({ apis: ['setTimeout'] });
  context.after(() => mock.timers.reset());
  return source;
}

// Lets the requests and notifications in flight on real HTTP arrive.
async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

// Whether the call has settled, read without waiting for it.
function watched<T>(call: Promise<T>): { settled: () => boolean } {
  let settled = false;
  call.then(() => { settled = true; }, () => { settled = true; });
  return { settled: () => settled };
}

// The report runs for 3 minutes and sends its progress every 20 seconds, 9 times in all.
async function reportForThreeMinutes(running: RunningReport): Promise<void> {
  for (let step = 1; step <= 9; step += 1) {
    mock.timers.tick(20 * SECOND);
    await running.progress(step);
    await settle();
  }
}

test('a tool that sends progress every 20 seconds runs for 3 minutes', async (context) => {
  const server = modernReportServer();
  const source = await connectedSource(server, context);
  const call = source.callTool('report', {});
  const running = await server.running;
  assert.notEqual(running.token, undefined, 'the call asks the server for progress');
  await reportForThreeMinutes(running);
  running.finish('The yearly report is ready.');
  assert.equal(await call, 'The yearly report is ready.');
  assert.equal(server.runs(), 1);
});

test('a tool silent for 60 seconds reads as interrupted, the server sees the cancel, and it runs once',
  async (context) => {
    const server = modernReportServer();
    const source = await connectedSource(server, context);
    const call = source.callTool('report', {});
    const running = await server.running;
    const cancelled = once(running.signal, 'abort');
    mock.timers.tick(60 * SECOND);
    assert.equal(await call, INTERRUPTED_RESULT);
    await cancelled;
    assert.equal(server.runs(), 1, 'the call is not sent again');
  });

test('the 60 seconds start again at each progress, so a tool that goes silent after it ends 60 seconds later',
  async (context) => {
    const server = modernReportServer();
    const source = await connectedSource(server, context);
    const call = source.callTool('report', {});
    const progress = watched(call);
    const running = await server.running;
    mock.timers.tick(50 * SECOND);
    await running.progress(1);
    await settle();
    mock.timers.tick(59 * SECOND);
    await settle();
    assert.equal(progress.settled(), false, 'the call is still open 109 seconds in');
    mock.timers.tick(SECOND);
    assert.equal(await call, INTERRUPTED_RESULT);
  });

// A session that asks for the report, then answers with the text the tool returned, keeping each request it got.
function reportingSession(): ProviderSession & { requests: ChatRequest[] } {
  const requests: ChatRequest[] = [];
  return {
    providerId: 'test',
    model: 'test',
    requests,
    chat: async (request: ChatRequest): Promise<ChatResponse> => {
      requests.push(request);
      if (requests.length === 1) {
        const toolCalls = [{ id: 'r1', name: 'report', arguments: {} }];
        return { message: { role: 'assistant', content: '', toolCalls }, finishReason: 'tool_calls', model: 'test' };
      }
      return { message: { role: 'assistant', content: 'Your report is ready.' }, finishReason: 'stop', model: 'test' };
    },
  };
}

test('the progress token and the progress messages never reach the model', async (context) => {
  const server = modernReportServer();
  const source = new McpToolSource(await listening(server.http, context));
  const session = reportingSession();
  const messages = [{ role: 'user' as const, content: 'Build my yearly report' }];
  const answer = runConversation({ session, tools: source, messages });
  const running = await server.running;
  await running.progress(1);
  await running.progress(2);
  running.finish('The yearly report is ready.');
  await answer;
  const sent = JSON.stringify(session.requests.at(-1)?.messages);
  assert.match(sent, /The yearly report is ready\./);
  assert.doesNotMatch(sent, /Step \d of 9/);
  assert.equal(sent.includes(`"${String(running.token)}"`), false);
});
