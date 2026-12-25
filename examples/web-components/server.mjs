// Serves index.html and the bookshop's MCP server at /api/mcp, the way a real site serves its tools.
// The MCP server is the 2026-07-28 revision's handler (@modelcontextprotocol/server), stateless over
// Streamable HTTP: a current client discovers it in one request and lists tools in the next, where the
// previous 1.x server refused the discovery (400) and the client fell back through a whole second
// handshake (#1275). Clients of the 2025 revisions still work: the handler's default legacy fallback
// answers their initialize handshake. A request from another origin goes through only when
// ALLOWED_ORIGIN names it, and gets 403 otherwise (cors.mjs).

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { z } from 'zod';
import { BOOK_TOOLS, MOODS, SEARCH_BOOKS, searchBooks } from './catalog.mjs';
import { prepareMcp } from './cors.mjs';

const PORT = 7107;
// The sites that may call this server from another origin, separated by commas, or *. Empty while the page and the
// server share one origin.
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN ?? '';

function bookServer() {
  const server = new McpServer({ name: 'bookshop', version: '0.1.0' });
  server.registerTool(SEARCH_BOOKS, {
    description: BOOK_TOOLS[0].description,
    // maxPages also arrives as text such as "300"; searchBooks reads that, as it always has.
    inputSchema: {
      mood: z.enum(MOODS).optional(),
      // maxPages arrives as a number or a numeric string such as "300"; searchBooks accepts both.
      maxPages: z.union([z.number(), z.string()]).optional(),
    },
    // readOnlyHint tells an MCP client that the search only reads the catalog, so the client may run it without
    // asking the visitor first.
    annotations: { readOnlyHint: true },
  }, async ({ mood, maxPages }) => {
    const found = searchBooks({ mood, maxPages });
    if ('error' in found) {
      return { isError: true, content: [{ type: 'text', text: found.error }] };
    }
    return { content: [{ type: 'text', text: JSON.stringify(found.books) }] };
  });
  return server;
}

const mcpHandler = toNodeHandler(createMcpHandler(() => bookServer(), { maxRequestBodySize: 16 * 1024 }));

async function handleMcp(request, response) {
  if (prepareMcp(request, response, ALLOWED_ORIGIN)) {
    return;
  }
  await mcpHandler(request, response);
}

async function handlePage(response) {
  const page = await readFile(new URL('./index.html', import.meta.url));
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
}

createServer((request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  const handled = pathname === '/api/mcp' ? handleMcp(request, response) : handlePage(response);
  handled.catch((error) => {
    console.error(error);
    response.writeHead(500).end();
  });
}).listen(PORT, () => console.log(`Bookshop on http://localhost:${PORT}`));
