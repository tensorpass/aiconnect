# Run the AI Connect bookshop example on Windows

This example adds an AI chat to a plain HTML bookshop page. A small Node.js server serves the page and exposes the book catalogue as an MCP tool.

## Before you start

- Install Node.js 26 or later. npm is included with the Node.js installer.
- Use a desktop browser supported by AI Wallet, such as Chrome or Firefox.
- Install the AI Wallet browser extension and connect an AI account. The example uses the account you connect; you do not need to add a provider API key to this project.

## Get the example files

1. Open the [AI Connect repository](https://github.com/tensorpass/aiconnect).
2. Select **Code**, then **Download ZIP**.
3. Extract the ZIP file.
4. In File Explorer, open the extracted `aiconnect` folder, then open `examples`, then `web-components`.

You do not need Git to download or run this example.

## Start the local server

1. While File Explorer is showing the `web-components` folder, click its address bar.
2. Type `powershell` and press Enter. A PowerShell window opens in that folder.
3. Check that Node.js and npm are available:

   ```powershell
   node --version
   npm --version
   ```

   The Node.js version should be `v26` or later. If PowerShell says that `node` or `npm` is not recognised, install Node.js 26 or later, close PowerShell, open it again from the `web-components` folder and retry.

4. Install the example's dependencies and start the server:

   ```powershell
   npm install
   npm start
   ```

5. Leave that PowerShell window open. When the server starts, it prints:

   ```text
   Bookshop on http://localhost:7107
   ```

6. Open [http://localhost:7107](http://localhost:7107) in your browser.

## Connect and try the chat

1. Open the page in a normal browser tab. AI Wallet browser extensions may not be available inside an embedded preview.
2. Use the chat's connect option and approve the local site in AI Wallet.
3. Ask a question such as **"Can you recommend a calm book for tonight?"**
4. The chat uses the `search_books` MCP tool to search the sample catalogue and then presents an answer using the AI account you connected.

The catalogue is only sample data; it is not a live shop or order system. In a browser or preview where the wallet extension is unavailable, the chat may offer the OpenRouter sign-in instead.

## Troubleshooting

| What you see | What to check |
| --- | --- |
| `node` or `npm` is not recognised | Install Node.js 26 or later, close PowerShell, reopen it from the `web-components` folder and try again. |
| The page does not load | Keep the PowerShell window running. Confirm that the server printed `http://localhost:7107`. |
| The server says the address is already in use | Another process may already be using port `7107`. Close the other copy of this example, then run `npm start` again. |
| The chat says AI Wallet is unavailable | Confirm that the extension is installed and enabled in this browser, then reload the page. |
| The page is inside StackBlitz or another embedded preview | Open the preview in its own browser tab. Extensions may not be available inside an embedded frame. |
| The chat cannot find a book | Try a title, author, genre or mood that appears in the sample catalogue. |
| An MCP request fails | Leave the server window open and check it for an error. The page and the example server should use the same local origin. |

## Use the MCP server from another website

When a page on another origin calls this example's MCP server, allow that page's exact origin with the `ALLOWED_ORIGIN` environment variable. In PowerShell, run:

```powershell
$env:ALLOWED_ORIGIN = "https://shop.example"
npm start
```

Replace `https://shop.example` with the full origin of the site that embeds the chat. For multiple sites, separate the origins with commas. Avoid `*` on a public production server unless you deliberately intend to allow every origin.

The CORS behaviour is implemented and tested in `cors.mjs` and `cors.test.mjs`. For all element attributes, see the [Web Components guide](https://tensorpass.app/docs/modules/web-components).
