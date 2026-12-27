// A task of a 2025-11-25 server whose `tasks/result` answer is cut on its way (legacyTasks.ts): a clean SSE end, a
// socket reset, or a gateway 504. The task finishes on the server, and its result reaches the model by retrying
// `tasks/result` for the same task id on the existing session, without resending `tools/call`.

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, request as forward } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mock, test } from 'node:test';
import type { TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import type { Client, RequestOptions } from '@modelcontextprotocol/client';
import { McpToolSource } from '../mcpToolSource.ts';
import { legacyResult } from './legacyTasks.ts';
import { legacyTaskServer, listening, sessionedLegacyTaskServer } from './taskServers.testing.ts';

type Cut = 'none' | 'clean end' | 'reset' | 'gateway 504';

const INTERRUPTED = 'Tool error: This action was interrupted. Its outcome is unknown; check before doing it again.';
const RESULT_WAIT_MS = 5_000;

async function arrived(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

// Passes a request to the server transparently.
function pass(target: string, { req, res, body }: { req: IncomingMessage; res: ServerResponse; body: Buffer }): void {
  const up = forward(target, { method: req.method, headers: req.headers, agent: false }, (answer) => {
    res.writeHead(answer.statusCode ?? 502, answer.headers);
    res.flushHeaders();
    answer.pipe(res);
  });
  up.on('error', () => res.destroy());
  res.on('close', () => up.destroy());
  up.end(body);
}

// A proxy that intercepts the first `tasks/result` to cut its answer, and counts every `tasks/result` it sees.
async function cuttingProxy(target: string, how: Cut, t: TestContext) {
  let results = 0;
  const sessionIds: string[] = [];
  let cut = () => {};
  let seen = () => {};
  const held = new Promise<void>((resolve) => {
    seen = resolve;
  });
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const isResult = body.includes('"tasks/result"');
      if (isResult) {
        results += 1;
        const sessionId = req.headers['mcp-session-id'];
        if (typeof sessionId === 'string') {
          sessionIds.push(sessionId);
        }
      }
      const first = isResult && results === 1;
      if (first && how === 'gateway 504') {
        cut = () => res.writeHead(504).end('Gateway Timeout');
        seen();
        return;
      }
      if (first && (how === 'clean end' || how === 'reset')) {
        // Open a real SSE response stream so the client's transport enters its SSE reader before the cut.
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
        res.write(': open\n\n');
        cut = () => (how === 'reset' ? res.socket?.destroy() : res.end());
        seen();
        return;
      }
      pass(target, { req, res, body });
      if (first) {
        seen();
      }
    });
  });
  server.listen(0, '127.0.0.1');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
  return { url, held, cut: () => cut(), results: () => results, sessionIds: () => sessionIds };
}

for (const how of ['none', 'clean end', 'reset', 'gateway 504'] as const) {
  test(`a finished 2025-11-25 task reaches the model, cut of tasks/result: ${how}`, async (t) => {
    const tasks = legacyTaskServer();
    const proxy = await cuttingProxy(await listening(tasks.http, t), how, t);
    const source = new McpToolSource(proxy.url);
    await source.listTools();
    const stop = new AbortController();
    t.after(() => stop.abort());

    const call = source.callTool('report', {}, { callId: 'c1', conversationId: 'v1', signal: stop.signal });
    call.catch(() => {});
    await tasks.created;
    await proxy.held;
    await delay(200);
    proxy.cut();
    tasks.finish('REPORT READY');

    const got = await Promise.race([call, delay(RESULT_WAIT_MS, 'still waiting', { ref: false })]);
    assert.equal(got, 'REPORT READY');
    assert.equal(tasks.runs(), 1);
    if (how === 'none') {
      assert.equal(proxy.results(), 1);
    } else {
      assert.ok(proxy.results() >= 2, `expected retry after ${how}, saw ${proxy.results()} requests`);
    }
  });
}

test('a sessioned 2025-11-25 server recovers a cut tasks/result on the same Mcp-Session-Id', async (t) => {
  const tasks = sessionedLegacyTaskServer();
  const proxy = await cuttingProxy(await listening(tasks.http, t), 'clean end', t);
  const source = new McpToolSource(proxy.url);
  await source.listTools();
  const stop = new AbortController();
  t.after(() => stop.abort());

  const call = source.callTool('report', {}, { callId: 'c1', conversationId: 'v1', signal: stop.signal });
  call.catch(() => {});
  await tasks.created;
  await proxy.held;
  await delay(200);
  proxy.cut();
  tasks.finish('REPORT READY');

  const got = await Promise.race([call, delay(RESULT_WAIT_MS, 'still waiting', { ref: false })]);
  assert.equal(got, 'REPORT READY');
  assert.equal(tasks.runs(), 1);
  const ids = proxy.sessionIds();
  assert.ok(ids.length >= 2);
  assert.equal(new Set(ids).size, 1, 'every tasks/result kept the same Mcp-Session-Id');
});

for (const [label, fail] of [
  ['504s', () => Promise.resolve(new Response('Gateway Timeout', { status: 504 }))],
  ['cut SSE streams', () => Promise.resolve(new Response(new ReadableStream({
    start(controller) {
      controller.close();
    },
  }), { status: 200, headers: { 'content-type': 'text/event-stream' } }))],
] as const) {
  test(`persistent ${label} on tasks/result exhaust bounded retries and return interrupted without hanging`,
    async (t) => {
      const tasks = legacyTaskServer();
      let results = 0;
      const source = new McpToolSource(await listening(tasks.http, t), 'reports', {
        fetch: (url, init) => {
          if (String(init?.body).includes('"tasks/result"')) {
            results += 1;
            return fail();
          }
          return fetch(url, init);
        },
      });
      await source.listTools();
      mock.timers.enable({ apis: ['setTimeout', 'Date'] });
      t.after(() => mock.timers.reset());

      let outcome: unknown;
      void source.callTool('report', {}).then((result) => {
        outcome = result;
      });
      await tasks.created;
      for (let turn = 0; turn < 20 && outcome === undefined; turn += 1) {
        await arrived();
        mock.timers.tick(8_000);
      }
      await arrived();
      assert.equal(outcome, INTERRUPTED);
      assert.equal(results, 7);
      assert.equal(tasks.runs(), 1);
    });
}

test('visitor Stop during tasks/result backoff cancels the task and rejects promptly', async (t) => {
  const tasks = legacyTaskServer();
  let firstFailed = () => {};
  const failed = new Promise<void>((resolve) => {
    firstFailed = resolve;
  });
  let results = 0;
  const source = new McpToolSource(await listening(tasks.http, t), 'reports', {
    fetch: (url, init) => {
      if (String(init?.body).includes('"tasks/result"')) {
        results += 1;
        firstFailed();
        return Promise.resolve(new Response('Gateway Timeout', { status: 504 }));
      }
      return fetch(url, init);
    },
  });
  await source.listTools();
  const stop = new AbortController();
  const call = source.callTool('report', {}, { signal: stop.signal });
  const taskId = await tasks.created;
  await failed;
  // Abort while inside the 250ms backoff pause before the second attempt.
  await delay(50);
  stop.abort();
  await assert.rejects(call, { name: 'AbortError' });
  await delay(50);
  assert.equal(results, 1);
  assert.deepEqual(tasks.cancels(), [taskId]);
});

test('a ProtocolError on tasks/result for a forgotten task is not retried', async (t) => {
  const tasks = legacyTaskServer();
  let results = 0;
  const source = new McpToolSource(await listening(tasks.http, t), 'reports', {
    fetch: (url, init) => {
      if (String(init?.body).includes('"tasks/result"')) {
        results += 1;
        tasks.forget();
      }
      return fetch(url, init);
    },
  });
  await source.listTools();
  const got = await source.callTool('report', {});
  assert.equal(got, INTERRUPTED);
  assert.equal(results, 1);
  assert.equal(tasks.runs(), 1);
});

test('a finite task ttlMs caps tasks/result retries and per-attempt timeouts', async (t) => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  t.after(() => mock.timers.reset());
  const timeouts: (number | undefined)[] = [];
  const client = {
    request: async (_req: unknown, _schema: unknown, options?: RequestOptions) => {
      timeouts.push(options?.timeout);
      throw new TypeError('fetch failed');
    },
  } as unknown as Client;

  let outcome: unknown = 'pending';
  void legacyResult(client, { taskId: 't1', status: 'working', ttlMs: 600 }, undefined).then((got) => {
    outcome = got;
  });
  // Backoff delays are 250ms then 500ms (total 750ms > 600ms ttl), so retries stop after 2 attempts.
  await arrived();
  mock.timers.tick(250);
  await arrived();
  mock.timers.tick(350);
  await arrived();
  assert.equal(outcome, null);
  assert.deepEqual(timeouts, [600, 350]);
});
