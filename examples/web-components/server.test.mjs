// A smoke test of the example's server, started as a child process on a port the OS picks: the MCP endpoint a page
// calls, the answer to a body that is not JSON, the error of an unknown method, and the CORS headers of a request
// from another origin. It runs under `npm test`, with no browser and no dependency of its own.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('./server.mjs', import.meta.url));
// The headers an MCP client sends: a JSON body, and a stream or a JSON answer.
const MCP_HEADERS = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };

// Starts the server with PORT=0 and ALLOWED_ORIGIN=*, and answers with its address once it prints the port it took.
function startServer() {
  const child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, PORT: '0', ALLOWED_ORIGIN: '*' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  return new Promise((resolve, reject) => {
    let printed = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      printed += chunk;
      const port = /localhost:(\d+)/.exec(printed)?.[1];
      if (port) {
        resolve({ child, origin: `http://127.0.0.1:${port}` });
      }
    });
    child.on('exit', (code) => reject(new Error(`The server exited with ${code}: ${printed}`)));
  });
}

test('the server answers a tool call, a bad body, an unknown method and the CORS headers', async (context) => {
  const { child, origin } = await startServer();
  context.after(() => child.kill());
  const post = (body, headers = {}) => fetch(`${origin}/api/mcp`, {
    method: 'POST',
    headers: { ...MCP_HEADERS, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

  const called = await post({
    jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_books', arguments: { mood: 'calm' } },
  });
  assert.equal(called.status, 200);
  const answer = await called.json();
  const books = JSON.parse(answer.result.content[0].text);
  assert.deepEqual(books.map((book) => book.title), ['Piranesi', 'Gilead']);

  // A body the transport cannot parse is a JSON-RPC parse error, and the server keeps answering after it.
  const broken = await post('{"jsonrpc":"2.0",');
  assert.equal(broken.status, 400);
  assert.equal((await broken.json()).error.code, -32700);

  const listed = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.equal(listed.status, 200);
  assert.equal((await listed.json()).result.tools[0].name, 'search_books');

  // A method the server does not hold is the JSON-RPC error the SDK writes.
  const unknown = await post({ jsonrpc: '2.0', id: 3, method: 'tools/unknown' });
  assert.equal((await unknown.json()).error.code, -32601);

  // A page on another origin names its Origin in the preflight and in its request, and ALLOWED_ORIGIN=* answers *.
  const crossOrigin = await post({ jsonrpc: '2.0', id: 4, method: 'tools/list' }, { origin: 'https://shop.example' });
  assert.equal(crossOrigin.headers.get('access-control-allow-origin'), '*');
  assert.equal(crossOrigin.headers.get('access-control-expose-headers'), 'mcp-session-id');

  const preflight = await fetch(`${origin}/api/mcp`, {
    method: 'OPTIONS',
    headers: { origin: 'https://shop.example', 'access-control-request-headers': 'content-type,mcp-method' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
});
