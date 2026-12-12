# AI Connect example: a chat on a plain HTML page

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/tensorpass/aiconnect/tree/main/examples/web-components?file=index.html)

A bookshop page with no build step. One script tag from jsDelivr adds `<aiconnect-chat>`. The chat queries the shop's catalog through the MCP server that `server.mjs` runs at `/api/mcp`. Each answer runs on the visitor's own AI account.

## Run it

On StackBlitz, the project installs and starts by itself. AI Wallet works on top level pages, so open the preview in its own tab with the arrow at the top right of the preview, then connect your AI from the chat. Inside the editor's preview, the chat shows the OpenRouter sign in.

On your computer:

```bash
npm install
npm start
```

The page is at http://localhost:7107.

## A chat on another site

GoHighLevel, Webflow, Wix, Squarespace and Framer can paste the script tag and `<aiconnect-chat>`,
and they cannot serve `/api/mcp` on the site's own domain. Run this server where you can, and point the
chat at it with `mcp="https://tools.example.com/api/mcp"`. Name the site so the browser may read the tools:

```bash
ALLOWED_ORIGIN=https://mysite.example npm start
```

Several sites, separated by commas, are allowed too. `ALLOWED_ORIGIN=*` echoes whichever origin called.
That is safe here because the server sets no cookie. A preflight gets 204, and the answer carries that
origin, the method POST, and the headers `content-type`, `accept`, `mcp-protocol-version` and
`mcp-session-id`.

## Files

| File | What it does |
|---|---|
| `index.html` | The page, the script tag and the chat element with its system prompt, suggestions and tool labels |
| `server.mjs` | Serves the page and the Streamable HTTP MCP server at `/api/mcp` |
| `catalog.mjs` | The five books and the `search_books` tool |

The [Web Components guide](https://tensorpass.app/docs/modules/web-components) lists every attribute of the chat.
