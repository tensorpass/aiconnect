# AI Connect demo: the bookshop playground

The demo is a bookshop whose chat answers on each visitor's own AI account, through AI Wallet or a sign in
from the page. It shows the interface modules, the chat hook and SDK mode against the same catalog, so a
change to a package can be tried by hand before it ships.

## Start it

From a fresh clone, at the repository root (Node.js 26 or later):

```bash
npm ci
npm run dev
```

`npm run dev` builds the four packages, since the demo imports their built files, then starts the demo on
http://localhost:4605. Open it in a browser with AI Wallet and one account connected in it, or sign in with
OpenRouter from the chat in a browser without the extension.

To serve a production build instead:

```bash
npm run build
npm --workspace @tensorpass/demo run preview
```

The preview listens on the same port, 4605.

## The pages

| Page | What it shows |
| --- | --- |
| `/` | The bookshop chat, on the chat hook or in SDK mode. |
| `/?module=inline` | The modules playground, see the parameters below. |
| `/elements.html` | The same interface modules as Web Components on a plain HTML page, no React. |
| `/approvals.html` | The store manager's desk, where deletions asked for in the playground are approved or refused. |
| `/callback.html` | The return page of a sign in started from the demo. Nothing to open by hand. |

## The modules playground

Adding `module` to the address opens the playground, and every setting lives in the address, so a link opens
the same view:

| Parameter | Values | What it picks |
| --- | --- | --- |
| `module` | `panel`, `popup`, `inline`, `page`, `search` | The form of the interface module. Its presence opens the playground. |
| `lang` | `en`, `fr`, `he`, `ar`, `zh` | The language of the modules. |
| `theme` | `light`, `dark` | The colour theme. |
| `approval` | `ask`, `auto`, `trust` | How tool calls are approved, for the shop's order tool. `ask` unless it says otherwise. |
| `attachments` | present or absent | Turns on the files and the voice of a question. |
| `factor` | `passkey`, `code` | Puts the shop's refund behind a passkey or an authenticator code, and its deletion behind the store manager at `/approvals.html`. Absent means no second factor. |
| `cosign` | seconds | How long a deletion request waits for the store manager. 24 hours when left out. |

For example, a French inline chat in the dark theme, with attachments:

```
http://localhost:4605/?module=inline&lang=fr&theme=dark&attachments=1
```

Three more parameters are read when the page loads, in the playground and on the bookshop alike: `siteKey`
tries another TensorPass site key than `VITE_TENSORPASS_SITE_KEY`, `devId` sets the developer payout address
the sign in and the gateway calls carry, and `freeAnswers=false` turns TensorPass's free answers off.

## SDK mode

On the bookshop page, the SDK mode tab runs the same chat through an AI SDK a site could already use,
answered through `AiConnect.fetch` and `sdkOptions` instead of the chat hook. The picker switches between
the Vercel AI SDK, the OpenAI, Anthropic and Google SDKs, LangChain and LlamaIndex. The catalog tools and
the transcript stay the same, so the modes can be compared on one question.

## The browser tests

```bash
npm --workspace @tensorpass/demo run e2e
```

The Playwright tests in `e2e/` run on their own dev server, port 4615, with no wallet installed. The
gateway is played, not called: `e2e/playedGateway.ts` intercepts the gateway's answers in the browser, so
free answers, sign in and model replies are scripted per test and no account is needed. Phones are emulated
in Chromium from Playwright's device list, since the step reads the user agent alone.
