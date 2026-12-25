# Bookshop Demo (`@tensorpass/demo`)

A bookshop whose chat runs on `@tensorpass/aiconnect` and `@tensorpass/aiconnect-react`, with a page of the Web Components of `@tensorpass/aiconnect-elements`. The Vite plugin `server/demoServer.ts` serves the shop's MCP server and its other routes, in development and in preview.

## Running locally

You need Node.js 26 or later. From the repository root:

```bash
npm ci
npm run dev
```

`npm run dev` builds the four packages, since the demo imports their built files, then serves the demo on http://localhost:4605. A second server on that port stops with an error.

To build the packages and the demo, then preview the production bundle:

```bash
npm run build
npm --workspace @tensorpass/demo run preview
```

A conversation needs an AI account, connected in AI Wallet or signed in to on the page.

## Pages

- `/`: the bookshop's chat, on the chat hook or in SDK mode. With `module` in the address, the playground of the interface modules.
- `/elements.html`: a plain HTML page that mounts the Web Components of `@tensorpass/aiconnect-elements`.
- `/approvals.html`: the store manager's desk, where the deletions that need a second person are approved or declined.
- `/callback.html`: the page a web sign in returns to.

## Playground parameters

`src/modules/playgroundSettings.ts` reads these from the address of `/`, so a link opens one configuration, such as http://localhost:4605/?module=popup&lang=he&theme=dark. The playground opens when `module` is present, and a value outside the list counts as the default.

| Parameter | Values | Default | What it sets |
| --- | --- | --- | --- |
| `module` | `panel`, `popup`, `inline`, `page`, `search` | `panel` | The form of the module |
| `lang` | `en`, `fr`, `he`, `ar`, `zh` | `en` | The language, from right to left for `he` and `ar` |
| `theme` | `light`, `dark` | `light` | The colour theme |
| `approval` | `ask`, `auto`, `trust` | `ask` | The approval mode of the shop's order tool |
| `attachments` | present or absent, such as `&attachments` | absent | Files and voice in a question |
| `factor` | `none`, `passkey`, `code` | `none` | The second factor of a refund: a passkey, or a code from an authenticator app |
| `cosign` | a number of seconds above 0 | 24 hours | How long a deletion waits for the store manager |

## Client parameters

`src/main.tsx` reads these when the page loads, with or without the playground:

| Parameter | What it sets |
| --- | --- |
| `siteKey` | The site's TensorPass key. Without it, the page uses `VITE_TENSORPASS_SITE_KEY`. |
| `devId` | The developer's payout address, carried by the TensorPass sign in and the gateway's calls. |
| `freeAnswers` | `false` turns TensorPass's free answers off. |

## SDK mode

Once an account is connected, the bookshop's chat on `/` shows a switch between **Chat hook** and **SDK mode**. SDK mode runs the same chat on the same connected account, through an AI SDK a site may already use: Vercel AI SDK, OpenAI SDK, Anthropic SDK, Google Gen AI, LangChain or LlamaIndex.

## End to end tests

The browser tests in `e2e/` start their own server on port 4615. They need the built packages and Playwright's Chromium, and no AI account: `e2e/playedGateway.ts` answers in the place of `plan.tensorpass.app`. From the repository root, after `npm ci`, with the browser installed once:

```bash
npx --no playwright install chromium
npm run build -w packages
npm run e2e
```
