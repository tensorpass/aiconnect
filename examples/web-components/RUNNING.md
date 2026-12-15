# Run the AI Connect bookshop example

This example adds an AI chat to a plain HTML bookshop page. The page is served by a small Node.js server, which also exposes the book catalogue as an MCP tool.

## Before you start

- Install Node.js 26 or later. The repository's contributor instructions require Node.js 26 or later.
- Use a recent desktop browser. AI Wallet is available for Chrome-family browsers and Firefox.
- Install the AI Wallet browser extension and connect an AI account in it. You can use an account supported by the wallet; the visitor's own account answers the chat.
- You do not need a separate provider API key for this example.

## Start the example

From the repository root, open a terminal and run:

```bash
cd examples/web-components
npm install
npm start
```

The server prints the local address:

```text
Bookshop on http://localhost:7107
```

Open http://localhost:7107 in your browser.

## Connect and ask a question

1. Open the page in a normal browser tab (not inside an embedded editor preview).
2. Select the chat's connect option and approve the site in AI Wallet.
3. Ask a question such as **"Can you recommend a calm book for tonight?"**
4. The chat uses the `search_books` MCP tool to search the example catalogue and then presents an answer using the AI account you connected.

The example is intentionally small: it demonstrates the browser component and a site's MCP tool endpoint, not a production catalogue or order system.

## If something does not work

| What you see | First thing to check |
| --- | --- |
| The page does not load | Confirm the server is still running and that the terminal printed `http://localhost:7107`. |
| The chat says AI Wallet is unavailable | Confirm the extension is installed and enabled for this browser, then reload the page. |
| The chat is shown inside StackBlitz or another preview frame | Open the preview in its own browser tab. Wallet extensions may not be available inside embedded previews. |
| The site is not connected | Use the chat's connect option and approve this local site in the wallet. |
| The chat cannot find a book | Try a simple query using a title, author, genre or mood present in the sample catalogue. |
| A request to the MCP endpoint fails | Keep the terminal open and check its output for a server error. Make sure the page and server are both using the same local origin. |

## Use the example from another website

If the page is hosted on a different origin from the MCP server, set `ALLOWED_ORIGIN` to the exact origin of the site before starting the server. For example:

```bash
ALLOWED_ORIGIN=https://shop.example npm start
```

On Windows PowerShell:

```powershell
$env:ALLOWED_ORIGIN = "https://shop.example"
npm start
```

For multiple allowed sites, separate origins with commas. Do not use `*` for a public production server unless you intentionally want to allow every origin. The server's CORS behaviour is implemented and tested in `cors.mjs` and `cors.test.mjs`.

For the full list of element attributes, see the [Web Components guide](https://tensorpass.app/docs/modules/web-components).
