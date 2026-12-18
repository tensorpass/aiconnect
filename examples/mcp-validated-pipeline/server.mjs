import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const TOOL_NAME = 'quote_order';
const PRICES_CENTS = { notebook: 250, pen: 100 };
const MAX_QUANTITY = 25;

const INPUT_SCHEMA = {
  type: 'object',
  properties: {
    sku: { type: 'string', enum: Object.keys(PRICES_CENTS) },
    quantity: { type: 'integer', minimum: 1, maximum: MAX_QUANTITY },
  },
  required: ['sku', 'quantity'],
  additionalProperties: false,
};

function errorResult(message) {
  return { isError: true, content: [{ type: 'text', text: message }] };
}

function validateInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { error: 'Arguments must be an object.' };
  }
  if (Object.keys(value).some((key) => key !== 'sku' && key !== 'quantity')) {
    return { error: 'Only sku and quantity are allowed.' };
  }
  if (typeof value.sku !== 'string' || !Object.hasOwn(PRICES_CENTS, value.sku)) {
    return { error: 'sku must be notebook or pen.' };
  }
  if (!Number.isSafeInteger(value.quantity) || value.quantity < 1 || value.quantity > MAX_QUANTITY) {
    return { error: `quantity must be an integer from 1 through ${MAX_QUANTITY}.` };
  }
  return { value: { sku: value.sku, quantity: value.quantity } };
}

function validQuote(value, input) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const expectedKeys = ['currency', 'quantity', 'sku', 'totalCents', 'unitPriceCents'];
  if (Object.keys(value).toSorted().join(',') !== expectedKeys.toSorted().join(',')) {
    return false;
  }
  const unitPriceCents = PRICES_CENTS[input.sku];
  return value.sku === input.sku
    && value.quantity === input.quantity
    && value.unitPriceCents === unitPriceCents
    && value.totalCents === unitPriceCents * input.quantity
    && value.currency === 'USD';
}

function quoteOrder({ sku, quantity }) {
  const unitPriceCents = PRICES_CENTS[sku];
  return { sku, quantity, unitPriceCents, totalCents: unitPriceCents * quantity, currency: 'USD' };
}

function mcpServer(quote = quoteOrder) {
  const server = new Server({ name: 'validated-orders', version: '1.0.0' }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [{
      name: TOOL_NAME,
      description: 'Calculate a validated order quote.',
      inputSchema: INPUT_SCHEMA,
    }],
  }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    if (params.name !== TOOL_NAME) {
      return errorResult(`Unknown tool: ${params.name}`);
    }
    const parsed = validateInput(params.arguments);
    if ('error' in parsed) {
      return errorResult(parsed.error);
    }
    const result = await quote(parsed.value);
    if (!validQuote(result, parsed.value)) {
      return errorResult('Quote service returned an invalid result.');
    }
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  });
  return server;
}

export function createHttpServer({ quote } = {}) {
  return createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    if (pathname !== '/api/mcp') {
      response.writeHead(404).end('Not found');
      return;
    }
    const server = mcpServer(quote);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    response.on('close', () => {
      void transport.close();
      void server.close();
    });
    void server.connect(transport)
      .then(() => transport.handleRequest(request, response))
      .catch((error) => {
        console.error('MCP request failed:', error);
        if (!response.headersSent) {
          response.writeHead(500).end('MCP request failed');
        } else {
          response.destroy(error);
        }
      });
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const port = Number(process.env.PORT ?? 7110);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new RangeError('PORT must be an integer from 1 through 65535.');
  }
  createHttpServer().listen(port, '127.0.0.1', () => {
    console.log(`Validated MCP server listening at http://127.0.0.1:${port}/api/mcp`);
  });
}