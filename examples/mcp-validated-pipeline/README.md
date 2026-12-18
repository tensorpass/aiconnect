# Validated MCP pipeline

A small Streamable HTTP MCP server that accepts validated order-quote requests and validates its quote service's
output before returning it. The tests call it through `McpToolSource` from `@tensorpass/aiconnect`; no AI account,
model API key, or external service is needed.

Use Node.js 26 or newer.

## Run it

```bash
npm install
npm test
npm start
```

The server listens on `http://127.0.0.1:7110/api/mcp`. Set `PORT` to use another port.

The `quote_order` tool accepts exactly a `sku` (`notebook` or `pen`) and an integer `quantity` from 1 through 25.
The server validates these at runtime, even though it also publishes a strict input schema. It validates the quote
result's shape and arithmetic before returning it; malformed arguments and invalid service results become clean MCP
tool errors.

`pipeline.test.mjs` exercises a valid quote, malformed and boundary inputs, and a malformed quote-service result.
