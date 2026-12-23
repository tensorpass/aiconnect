# AI Connect example: e-commerce product Q&A

A product page with an "Ask about this product" chat. The assistant answers
from the product's own data — price, waterproofing, sizes and stock, shipping,
returns, warranty — and each answer runs on the visitor's own AI account, so
the store pays nothing per answer and holds no provider key.

The page is plain HTML with no build step. One script tag from jsDelivr
defines `<aiconnect-chat>`, and the chat reads the product through two
in-page tools (`get_product` and `check_size` in `product.mjs`), handed to
the element through its `tools` property. No backend and no MCP server are
needed, which suits a static storefront or a single landing page. A store
whose catalog lives on a server can serve the same two tools from an MCP
server instead and point the chat at it with `mcp="/api/mcp"`.

## Run it

Serve the folder over HTTP (ES modules do not load from `file://`):

```bash
npx serve .
# or: python3 -m http.server 7108
```

Open the page, connect your AI account in the chat (AI Wallet extension, or
sign in to OpenRouter), and ask "Is it waterproof?" or "Do you have size 43?".

For a real store, create a site key and add it to the script tag as
`data-site-key="tpk_..."`:

```bash
npx @tensorpass/aiconnect site-key shop.example
```

## Adapt it to your store

1. Replace `PRODUCT` in `product.mjs` with your product, or fetch it from
   your catalog API and build the same shape.
2. Keep the tool descriptions honest: the model decides when to call a tool
   from its description, so say what each tool returns.
3. Update the `system` prompt and `suggestions` on `<aiconnect-chat>` for
   your product. The prompt tells the model to call the tools before
   answering and to say so when the data does not cover a question, instead
   of guessing.

## Files

| File | What it does |
| --- | --- |
| `index.html` | The product page, the script tag and the chat element |
| `product.mjs` | Sample product data and the `get_product` / `check_size` tools |
| `product.test.mjs` | Tests for the product data and tools (`node --test`) |
