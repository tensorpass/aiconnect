# AI Connect example: a chat on a plain HTML page in Arabic

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/tensorpass/aiconnect/tree/main/examples/arabic-bookshop?file=index.html)

A bookshop page in Arabic, with no build step. One script tag from jsDelivr adds `<aiconnect-chat>`, which speaks Arabic through its `locale` attribute. The chat queries the shop's catalog through the MCP server that `server.mjs` runs at `/api/mcp`. Each answer runs on the visitor's own AI account.

The page reads right to left, as Arabic does: `dir="rtl"` on the `html` element turns the page, and the chat follows its locale for its own direction, its copy and the dictation language. The catalog, the moods the tool offers and the tool's description are in Arabic, since the model reads them from the page's language.

## Run it

On StackBlitz, the project installs and starts by itself. AI Wallet works on top level pages, so open the preview in its own tab with the arrow at the top right of the preview, then connect your AI from the chat. Inside the editor's preview, the chat shows the OpenRouter sign in.

On your computer:

```bash
npm install
npm start
```

The page is at http://localhost:7107.

## Files

| File | What it does |
|---|---|
| `index.html` | The page in Arabic, the script tag and the chat element with its system prompt, suggestions and tool labels |
| `server.mjs` | Serves the page and the Streamable HTTP MCP server at `/api/mcp` |
| `catalog.mjs` | The five books, their moods in Arabic, and the `search_books` tool |

The [Web Components guide](https://tensorpass.app/docs/modules/web-components) lists every attribute of the chat, and the "Languages and right to left" section of the [README](../../README.md) says how a module takes its language.
