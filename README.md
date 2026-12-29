# AI Connect: the SDK for website AI that runs on your visitors' AI accounts

[![npm](https://img.shields.io/npm/v/@tensorpass/aiconnect)](https://www.npmjs.com/package/@tensorpass/aiconnect)
[![Licence](https://img.shields.io/github/license/tensorpass/aiconnect)](LICENSE)
[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/gkmgamdkmlidbjfmheeghkcjdofdafge?label=Chrome%20Web%20Store)](https://chromewebstore.google.com/detail/ai-wallet/gkmgamdkmlidbjfmheeghkcjdofdafge)
[![Firefox Add-ons](https://img.shields.io/amo/v/ai-wallet?label=Firefox%20Add-ons)](https://addons.mozilla.org/en-US/firefox/addon/ai-wallet/)
[![App Store](https://img.shields.io/itunes/v/6840627315?label=App%20Store)](https://apps.apple.com/app/tensorpass/id6840627315)
[![CI](https://github.com/tensorpass/aiconnect/actions/workflows/ci.yml/badge.svg)](https://github.com/tensorpass/aiconnect/actions/workflows/ci.yml)
[![npm downloads](https://img.shields.io/npm/dm/@tensorpass/aiconnect)](https://www.npmjs.com/package/@tensorpass/aiconnect)

**Add an AI chat to your website that answers on each visitor's own ChatGPT, Claude or Gemini plan. Your site pays nothing per answer and holds no provider key.**

[Try it live](https://tensorpass.app) · [Docs](https://tensorpass.app/docs) · [StackBlitz example](https://stackblitz.com/github/tensorpass/aiconnect/tree/main/examples/web-components?file=index.html) · [Reference in this repository](#documentation)

## Check these defaults before you ship

| Default | What it means | How to change it |
| --- | --- | --- |
| With a site key, **free answers are on** | A visitor with no wallet or account gets answers through TensorPass and an AI provider, which **may train on the questions** and on what your tools return | `freeAnswers: false` ([details](#free-answers-need-the-site-key)). Use it on any page behind a login |
| **Tool approval is off** | Every tool the model asks for runs at once | Set `approval` ([Tool approval](#tool-approval)) |
| With a site key, the page **reports to TensorPass** | Beacons on load, on connect and on reaching your MCP server ([what they carry](docs/site-key.md)) | No key, no beacons. `announce: false` stops the MCP one |

## How AI Connect works

AI Connect is the open source SDK of [TensorPass](https://tensorpass.app) that lets the AI features of a website run on the AI account each visitor already pays for. The visitor holds a ChatGPT, Claude, Gemini, Grok or OpenRouter account, or an API key, in AI Wallet. On a computer, AI Wallet is a browser extension. On an iPhone or an iPad, it comes with the [TensorPass app](https://apps.apple.com/app/tensorpass/id6840627315), which adds the extension to Safari and has a browser of its own. On Android, Chrome and the other Chromium browsers offer Use TensorPass, which reaches the [TensorPass app](https://play.google.com/store/apps/details?id=app.tensorpass.aiwallet) from Google Play. The wallet sends each request from your site to the provider and signs it with the visitor's own account. The inference costs your site nothing. Your site needs no provider key. The visitor's credentials stay in the wallet.

A request from your page goes from the SDK to the wallet, then to the provider, and the answer comes back to your page as a stream.

```mermaid
sequenceDiagram
    participant Page as Your page (SDK)
    participant Wallet as AI Wallet (extension or app)
    participant Provider as Visitor's AI provider
    participant MCP as Your MCP server
    Page->>Wallet: connect()
    Wallet-->>Page: approved, answered by "ChatGPT"
    Page->>MCP: listTools()
    Page->>Wallet: chat(messages, tools)
    Wallet->>Provider: request with the visitor's credential
    Provider-->>Wallet: streamed answer and tool calls
    Wallet-->>Page: text and tool calls
    Page->>MCP: callTool(name, args)
    Page->>Wallet: chat(conversation with the tool result)
    Wallet-->>Page: final answer
```

1. AI Wallet places `window.aiwallet` in every page before your scripts run.
2. Your `AiConnect` client looks for the wallet and checks whether the visitor has approved your site. A site the visitor approved on an earlier visit is connected again without a click.
3. On a first visit, your connect button calls `connect()`. The wallet opens its approval window with your site's host and the account that will answer it.
4. The SDK reads your tool definitions from your MCP server and sends the conversation to the wallet through `chat`.
5. The wallet's background calls the provider with the visitor's credential and streams the answer back to your page.
6. When the model asks for a tool, the SDK calls your MCP server from the page, adds the result and asks the model again, until the model answers in plain text.

The [introduction](https://tensorpass.app/docs) describes a whole visit step by step.

Visitors without the wallet can sign in to OpenRouter or TensorPass on the page ([web accounts](docs/web-accounts.md)).

## AI Connect compared with calling a provider API directly

| Question | Your own provider API key | AI Connect with AI Wallet |
| --- | --- | --- |
| Who pays for each answer | Your site | The visitor's plan, credits or key |
| Where the provider key lives | On your server | In the visitor's encrypted wallet |
| Rate limits | One key shared by every visitor | Each visitor's own limits |
| Model choice | Your code picks it | The visitor picks it in the wallet |
| Visitors who can use the feature | Every visitor | Visitors with AI Wallet or the TensorPass app and an AI account, or with an OpenRouter account or a TensorPass plan they sign in to on the page, or, with a site key, free answers while they are available |
| Your tools | Called from your server | Served over MCP, called from the page |

## Try it in one minute

1. Add AI Wallet to your browser from the [Chrome Web Store](https://chromewebstore.google.com/detail/ai-wallet/gkmgamdkmlidbjfmheeghkcjdofdafge) (Chrome, Edge, Brave, Opera) or [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/ai-wallet/). On an iPhone or an iPad, install the [TensorPass app](https://apps.apple.com/app/tensorpass/id6840627315) from the App Store, which adds AI Wallet to Safari. On Android, Chrome and the other Chromium browsers offer Use TensorPass, which reaches the [TensorPass app](https://play.google.com/store/apps/details?id=app.tensorpass.aiwallet) from Google Play, and Firefox for Android adds AI Wallet from Firefox Add-ons.
2. Connect an AI account in the wallet: ChatGPT, Claude, Gemini, Grok, OpenRouter, an API key, or TensorPass's own plan.
3. Open https://tensorpass.app and ask the chat a question. The answer runs on your account and reads the docs through the site's MCP server.

## Add it to your site

Start by getting a TensorPass site key for your website (see [The site key](#the-site-key)). One command creates it, after you sign in to TensorPass in the browser it opens. The command needs [Node.js](https://nodejs.org), which brings `npx`. Without Node.js, create the same key on the page Your sites at https://plan.tensorpass.app/sites.

```bash
npx @tensorpass/aiconnect site-key shop.example
```

Then add one script tag and one element to any page:

```html
<script src="https://cdn.jsdelivr.net/npm/@tensorpass/aiconnect-elements@0.1/dist/aiconnect-elements.js"
  data-site-key="tpk_..." defer></script>
<aiconnect-chat variant="popup" system="You answer questions about this site."></aiconnect-chat>
```

If you have an MCP server, add `mcp="/api/mcp"` to the element so answers read your site's data. Add it only once the server answers there: an address with no server behind it fails every question.

`@0.1` follows every new 0.1.x release. To control what runs on your pages, pin an exact version (with an `integrity` hash and `crossorigin="anonymous"`, which cover this file only), or self-host the release's files.

## The site key

Set a site key on every site. The wallet and the OpenRouter sign in work without one, and the key is public: it starts with `tpk_`, belongs in the page's code, and grants no access by itself. From version 0.1.25 it turns on four things:

| With the key | What the visitor or the site gets |
| --- | --- |
| Free answers | A visitor who has neither AI Wallet nor a signed in account can get free answers on the site, with no install and no sign in, then the invitation to sign in ([Free answers need the site key](#free-answers-need-the-site-key)). Free answers depend on availability. |
| Sign in with TensorPass | The connect window offers the TensorPass plan beside OpenRouter ([web accounts](docs/web-accounts.md)). |
| Explore | The TensorPass app suggests the site in its browser, once the domain states the key. |
| The connector | TensorPass's connector for Claude and ChatGPT reaches the site's MCP tools at the address the page announces. |

A page whose client has no key gets none of the four, and the SDK writes a warning to the browser's console from version 0.1.25.

You get a key in one of three ways, each after signing in to TensorPass:

1. `npx @tensorpass/aiconnect site-key shop.example` opens the sign in in your browser, creates the key and prints where it goes for your project.
2. A coding agent calls `create_site_key` on TensorPass's account MCP server, `https://plan.tensorpass.app/mcp`. The `aiconnect-integrate` skill does it for you ([Skills for coding agents](docs/skills.md#skills-for-coding-agents)).
3. The page Your sites at https://plan.tensorpass.app/sites creates, copies and revokes keys.

The key works on `https://<domain>` and on `http://localhost` and `http://127.0.0.1` at any port. Pass it to the client:

| Stack | Env file line | Client |
| --- | --- | --- |
| Next.js | `NEXT_PUBLIC_TENSORPASS_SITE_KEY=tpk_...` | `new AiConnect({ siteKey: process.env.NEXT_PUBLIC_TENSORPASS_SITE_KEY })` |
| Vite (React, Vue, Svelte) | `VITE_TENSORPASS_SITE_KEY=tpk_...` | `new AiConnect({ siteKey: import.meta.env.VITE_TENSORPASS_SITE_KEY })` |
| Web Components | none | `data-site-key="tpk_..."` on the script tag, or `site-key` on the element |
| WordPress, Shopify | none | the Site key setting of the plugin or of the app embed |

Set the same variable in your host's environment for production builds. Then publish the line `tensorpass-key=<key>` on your domain so that Explore lists the site. The line goes in `https://<domain>/.well-known/tensorpass-site.txt` or in a TXT record named `_tensorpass.<domain>`. Once the site is deployed, `curl https://<domain>/.well-known/tensorpass-site.txt` or `dig TXT _tensorpass.<domain> +short` prints the line. TensorPass looks for it when a page loads the client with the key on `https://<domain>`, and it looks at most once every 10 minutes for a key. Until it finds the line, the key's page at https://plan.tensorpass.app/sites shows the tag Waiting for the domain.

### Free answers need the site key

Since 17 December 2026, a site that passes its site key answers a visitor who has no wallet and no account signed in. The first questions go to TensorPass's free answers, which depend on availability. The visitor types and gets an answer, with no install and no sign in. The modules show how many free answers are left under each answer. When none is left, they invite the visitor to sign in: TensorPass first, then the visitor's own AI through AI Wallet, as the extension on a computer and the app on a phone, then OpenRouter. A question asked after the free answers stays on screen under the invitation and goes out once the visitor signs in, and so does an answer the free answers ended after its tools ran. Both wait for a sign in the visitor starts from that page, or for the wallet ([What does a visitor without AI Wallet see?](docs/faq.md#what-does-a-visitor-without-ai-wallet-see)).

A visitor who signs in to TensorPass without a plan can also get free answers when they are available. When none is left, the chat offers TensorPass's plans with `free_week_used`, and the question goes out once a plan is active.

A site without a site key gets no free answers, and its visitors see the install step and the sign ins as before. The free answers need nothing else from the site: the modules and `useAiChat` send the questions on their own. `useAiChat()` returns `answering`, true while a question gets an answer from the wallet, an account or the free answers, and `free`, with the count left or the reason the free answers ended. The connection state carries the same `free` in `noWallet`, and `answeringState(state)` from `@tensorpass/aiconnect` gives the connection a question goes out on.

TensorPass's gateway counts and limits the free answers on its side, where no page can change them, and the site key works only from its own domain.

An admin panel, a back office or any page behind the site's own login turns the free answers off with `freeAnswers: false`. Its questions and its tools' results carry the site's own data, customers' orders or internal notes, and the free answers send them to an AI provider, which may use them to train its models. With `freeAnswers: false` the page keeps everything else the key gives: Sign in with TensorPass, Explore and the connector. A visitor signed in to nothing sees the install step and the sign ins, as on a site without a key. The Web Components take it as `free-answers="false"` on the element or `data-free-answers="false"` on their script tag.

```ts
const client = new AiConnect({ siteKey: 'tpk_...', freeAnswers: false });
```

## Install AI Connect

Install the core SDK and the React components from npm:

```bash
npm install @tensorpass/aiconnect @tensorpass/aiconnect-react
```

`@tensorpass/aiconnect-react` depends on `@tensorpass/aiconnect-design`, so you do not install the tokens yourself. React 19 or later is needed for the React package.

To try a page, you need one account connected in AI Wallet, either in a desktop Chrome, Edge, Brave, Opera or Firefox, on an iPhone or an iPad with the TensorPass app, in Safari or in the app's own browser, or on an Android phone, with the TensorPass app in Chrome or another Chromium browser, or with AI Wallet in Firefox. AI Wallet is on the [Chrome Web Store](https://chromewebstore.google.com/detail/ai-wallet/gkmgamdkmlidbjfmheeghkcjdofdafge) and on [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/ai-wallet/), the TensorPass app is on the [App Store](https://apps.apple.com/app/tensorpass/id6840627315) and on [Google Play](https://play.google.com/store/apps/details?id=app.tensorpass.aiwallet), and the [AI Wallet page](https://tensorpass.app/wallet) names the store for each browser.

## Quickstart with React

To see a chat before you install anything, open the [bookshop example in StackBlitz](https://stackblitz.com/github/tensorpass/aiconnect/tree/main/examples/web-components?file=index.html) and open its preview in its own tab, where AI Wallet works. The example uses the Web Components.

The React quickstart adds an AI chat to your app in two files. Wrap the app in the provider once, with a client built with [the site key](#the-site-key) from `.env.local`:

```tsx
// src/main.tsx
import { createRoot } from 'react-dom/client';
import { AiConnect } from '@tensorpass/aiconnect';
import { AiConnectProvider } from '@tensorpass/aiconnect-react';
import '@tensorpass/aiconnect-react/styles.css';
import { App } from './App.tsx';

const client = new AiConnect({ siteKey: import.meta.env.VITE_TENSORPASS_SITE_KEY });

createRoot(document.getElementById('root')!).render(
  <AiConnectProvider client={client} locale="en">
    <App />
  </AiConnectProvider>,
);
```

Then render a module where it belongs. In this example, the popup's answers use the tools of your MCP server:

```tsx
// src/App.tsx
import { AiChatPopup } from '@tensorpass/aiconnect-react';

const SYSTEM = 'You recommend books from this site\'s catalog. Always search the catalog before recommending.';

export function App() {
  return (
    <>
      {/* YourSite stands for your site's own components. */}
      <YourSite />
      <AiChatPopup system={SYSTEM} mcp="/api/mcp" suggestions={['A calm book for tonight']} />
    </>
  );
}
```

On a first visit, the visitor clicks the floating button to open the popup. On a site with [free answers](#free-answers-need-the-site-key), a visitor without a wallet or a signed in account can ask right away. When the free answers end or are unavailable, the popup offers to connect the visitor's AI.

For your own interface, use the [`useAiChat` hook](docs/custom-ui.md). Other stacks: [Next.js](https://tensorpass.app/docs/quickstart/nextjs), [Vue](https://tensorpass.app/docs/quickstart/vue), [Svelte](https://tensorpass.app/docs/quickstart/svelte), [plain JavaScript](https://tensorpass.app/docs/quickstart/javascript), [WordPress and Shopify](docs/skills.md#wordpress-and-shopify).

## Web Components quickstart for sites without React

With the Web Components, one script tag adds every module to a page, and no build step is needed. This suits WordPress pages, static sites and server rendered templates. Load the script from jsDelivr:

```html
<script src="https://cdn.jsdelivr.net/npm/@tensorpass/aiconnect-elements@0.1/dist/aiconnect-elements.js"
  data-site-key="tpk_..." defer></script>

<aiconnect-chat variant="popup" credit
  system="You answer questions about this site."></aiconnect-chat>
```

To self-host instead, serve `dist/aiconnect-elements.js` from the npm package `@tensorpass/aiconnect-elements` with your site's files and point the script tag at it, for example `src="/aiconnect-elements.js"`. A page whose elements name an MCP server also needs `dist/aiconnect-mcp.js` of the same release in the same folder, since the script loads it there on the first question. When that folder is on another host than the page, its server must send the `Access-Control-Allow-Origin` header with the file, as jsDelivr does, or each question fails. Version 0.1.30 weighs 760 KB on jsDelivr, about 225 KB with gzip, measured on 29 December 2026. A page with a tight script budget can load `aiconnect-loader.js` first. This file, under 10 KB and about 4 KB with gzip, draws the chat's button and loads the full script when the visitor points at the button or presses it. The [Web Components guide](https://tensorpass.app/docs/modules/web-components) lists every attribute.

When your site's data should answer, add your MCP server's address as `mcp` on each element:

```html
<aiconnect-chat variant="popup" mcp="/api/mcp" credit
  system="You recommend books from this site's catalog. Always search the catalog first."
  tool-labels='{"search_books": "Searching the catalog"}'></aiconnect-chat>

<aiconnect-search mcp="/api/mcp"
  system="You answer questions about this bookshop's catalog."
  suggestions='["A calm book for tonight", "Something funny"]'></aiconnect-search>
```

Leave `mcp` out until an MCP server answers at that address, since an address with no MCP server behind it fails every question.

Without an MCP server, you can give the chat its tools in the page and draw your own result cards: see [Web Components without an MCP server](docs/web-components.md).

## Tool approval

Approval is **off** until you pass `approval` to `runConversation`, `useAiChat`, a module or an element. Turn it on for any tool that writes, sends, deletes or spends, above all when tool results or attachments can carry text written by others.

```tsx
<AiChatPanel system={SYSTEM} mcp="/api/mcp"
  approval={{ mode: 'ask', rules: [{ tool: 'delete_*', effect: 'deny' }] }} />
```

Approval runs in the visitor's browser, so your MCP server must still check the visitor's rights on every call. See [tool approval](docs/tool-approval.md) for modes and rules, [second factor and second person](docs/tool-approval.md#second-factor-and-second-person), and [actions that must run once](docs/tool-approval.md#actions-that-must-run-once).

## Supported AI accounts and providers

AI Wallet holds the accounts and translates one chat format to each provider's API, so your code is the same for every account.

| Account | How the visitor connects it | Paid from |
| --- | --- | --- |
| ChatGPT plan | Sign in, then approve a code on OpenAI's page | Plan |
| Claude plan | Sign in on claude.ai | Plan |
| Gemini plan | Google sign in | Plan |
| Grok | Sign in, then approve a code on xAI's page | Plan |
| Muse (Meta) | Sign in, then approve a code | Plan |
| GLM (Z.ai) | Sign in and approve on Z.ai | Plan |
| Qwen | Sign in, then approve a code | Plan |
| MiniMax | Sign in, then approve a code | Plan |
| Kimi | Sign in, then approve a code | Plan |
| OpenRouter | Sign in on openrouter.ai | Credits |
| CodeBuddy | Sign in and approve on codebuddy.ai | Plan |
| MiMo (Xiaomi) | Authorize on the MiMo platform | Plan |
| Nous Portal | Sign in, then approve a code | Credits |
| TensorPass plan | Sign in with Google, GitHub or an email code | Monthly plan from TensorPass |
| API keys | DeepSeek, OpenAI, Gemini, Anthropic, Mistral, Perplexity, NVIDIA | The key's account |

The [providers page](https://tensorpass.app/docs/providers) gives each account's default model, its model list and how its sign in finishes. A missing provider can be proposed with the [connector form](https://tensorpass.app/connectors/propose).

AI Wallet runs in desktop Chrome, Edge, Brave and Opera from the [Chrome Web Store](https://chromewebstore.google.com/detail/ai-wallet/gkmgamdkmlidbjfmheeghkcjdofdafge), and in desktop Firefox from [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/ai-wallet/). Since 2 December 2026, Safari on an iPhone or an iPad runs it through the [TensorPass app](https://apps.apple.com/app/tensorpass/id6840627315), whose own browser gives its pages `window.aiwallet` too. On 10 December 2026, the App Store offers Mac users the app's iPad build 0.2.0, marked Designed for iPad and Not verified for macOS, on macOS 27.2 or later with an Apple M1 chip or later. Whether its Safari extension runs in Safari on a Mac has not been verified, and the app built for the Mac is not on the App Store yet. In Safari on a Mac, the install button reads "Add to Safari". On an iPhone, the wallet comes with the TensorPass app. The connect window takes the device from `client.walletRoute`. In Safari, the window shows the TensorPass app, and on an iPad presenting as a Mac the app's own browser as a second choice, since Firefox on an iPad sends the same user agent. In Chrome, Firefox or Edge, it shows how to open the page in Safari (iOS 17 and later, through `x-safari-https://`) or in the app's own browser (through `https://tensorpass.app/open?url=` and the page's address). A question the visitor sent before connecting rides in the fragment of the Safari link (`#aiconnect-draft=`), which stays in the browser, and comes back in Safari's question box as a draft for the visitor to send. The app link carries the page's address alone, since the tensorpass.app page that opens when the app is missing would receive the question in its query. The hand over leaves the question behind on a page whose address already has a fragment, and when its encoded form passes 4,096 bytes. In Safari, on a Mac as on an iPhone, a line under the button tells a visitor who already added the wallet to click AI Wallet in Safari's toolbar and choose Always Allow on Every Website among Safari's own options, since Safari runs an extension only on the sites the visitor allowed. On Android, Chrome, Samsung Internet, Edge, Opera, Brave and the other Chromium browsers offer Use TensorPass, which calls `client.handOverToApp()`: the page makes a session of its tab and an ECDH P-256 key pair with WebCrypto and opens the TensorPass app through an intent address, or its [Google Play listing](https://play.google.com/store/apps/details?id=app.tensorpass.aiwallet), public since 7 December 2026, when the app is missing. Back in the browser, the page reaches the app on the phone's loopback (ports 47760 to 47769) over a WebSocket whose frames are numbered and sealed with AES-GCM, and the SDK uses the wallet the app answers with as it uses `window.aiwallet`, with `host: 'local'`, again after a reload while the app keeps the session. Any app on the phone could send the TensorPass app the same intent with a site's address, so the app takes a session only once a page proves the site's origin. The first time a site reaches the app from a browser, the app returns the visitor through a landing: it opens the site's home page with a one time code in its fragment (`#tensorpass-bind=`), in a Custom Tab over the app where the browser offers them, and the home page proves the code and gives the app the site's origin binding, which the page made at its first Use TensorPass and keeps in `localStorage`, under `tensorpass.localConnection.binding`. The app lands on the home page alone, since a redirect carries the fragment to its target, and the path and query of a hand over, which any app can write, could name a redirect off the site. Each later Use TensorPass of the site in that browser proves the binding and comes straight back to the tab, with no landing and no question. The site's home page must build the client as it loads, or the landing finds no client to take its code. Chrome asks the visitor once whether the site may access other apps and services on the device. After Block, `client.localAccess` reads `denied` from the Permissions API's `loopback-network` (Chrome 145 and later), the step tells the visitor where to allow the site again (More, Site controls, Permissions, Apps on device), `handOverToApp` keeps the visitor on the page, and `client.onLocalAccessChange` brings Use TensorPass back once the site is allowed. Before Chrome asked, the step says to tap Allow. A module's TensorPass credit stays on such a page. Inside the app's own browser, whose wallet returns `host: 'app'`, the credit is left out. In Firefox for Android, the visitor adds the wallet from Firefox Add-ons. In a web view inside another app, the connect window links to the AI Wallet page.

## Packages

The SDK is four packages under the `@tensorpass` scope, plus a demo, three examples, a WordPress plugin and a Claude Code plugin.

| Package | What it gives your site |
| --- | --- |
| `@tensorpass/aiconnect` | `AiConnect`, the connection to the visitor's AI through the wallet. `AiConnect.fetch` and `sdkOptions`, which let the AI SDK you already use answer through the wallet. `runConversation`, the loop that runs your tools. `McpToolSource`, your tools read from your MCP server. The guards that run on every conversation. |
| `@tensorpass/aiconnect-react` | `AiConnectProvider`, the connect window, `useAiConnect`, `useAiChat`, and the interface modules `AiChatPanel`, `AiChatPopup`, `AiChatInline`, `AiChatPage` and `AiSearch`. Since 0.1.16, `@tensorpass/aiconnect-react/parts` gives the parts the modules draw a conversation with, such as the question box, a turn's answer and its tool calls, to a host that draws a conversation in its own pages with no `AiConnect` client. |
| `@tensorpass/aiconnect-elements` | The interface modules as Web Components, `<aiconnect-chat>` and `<aiconnect-search>`, in one script for sites without React, and a loader under 10 KB, about 4 KB with gzip, that loads that script when the visitor reaches for the chat. |
| `@tensorpass/aiconnect-design` | The `--aic-*` CSS tokens in light and dark, the TensorPass mark, the providers' marks and the key card colours shared by the wallet and the website. |
| `apps/demo` | A bookshop playground on port 4605, with every module at `?module=panel`, `popup`, `inline`, `page` or `search`, and the Web Components at `/elements.html`. |
| `examples/web-components` | A plain HTML page with a chat and a bookshop MCP server. It opens in StackBlitz. |
| `examples/vue` | A Vue 3 app with a chat on `@tensorpass/aiconnect` and a bookshop MCP server, the running version of the Vue quickstart. |
| `examples/nextjs` | A Next.js App Router bookshop with the side panel in a client component and a stateless MCP route. |
| `integrations/wordpress` | The WordPress plugin: the chat as a block and a shortcode, and the site's posts served as an MCP server. |
| `integrations/claude-code` | The Claude Code plugin: the five skills in its `skills` folder and the two TensorPass MCP servers. |

## Documentation

| In this repository | Covers |
| --- | --- |
| [Site key](docs/site-key.md) | Explore, what the page sends, developer payouts |
| [Web accounts](docs/web-accounts.md) | Sign in on the page, the return page |
| [MCP tools](docs/mcp-tools.md) | Long calls, tasks, discovery, images |
| [Tool approval](docs/tool-approval.md) | Modes, rules, approval tokens, idempotency |
| [Interface modules](docs/modules.md) | Props, persistence, theming, languages, failures |
| [AI SDK adapters](docs/ai-sdks.md) | OpenAI, Anthropic, Gemini, Vercel AI SDK, LangChain |
| [Security](docs/security.md) | Privacy model, Content Security Policy, wallet protocol |
| [Coding agents](docs/skills.md) | Skills, Claude Code plugin, WordPress, Shopify |
| [Your own interface](docs/custom-ui.md) | `useAiChat`, tool calls, failed and stopped turns |
| [Web Components tools](docs/web-components.md) | Tools and result cards without an MCP server |
| [FAQ](docs/faq.md) | Cost, credentials, browsers |

* [Introduction](https://tensorpass.app/docs)
* Quickstarts: [React](https://tensorpass.app/docs/quickstart/react), [Next.js](https://tensorpass.app/docs/quickstart/nextjs), [JavaScript](https://tensorpass.app/docs/quickstart/javascript), [Vue](https://tensorpass.app/docs/quickstart/vue), [Svelte](https://tensorpass.app/docs/quickstart/svelte), [WordPress](https://tensorpass.app/docs/quickstart/wordpress), [Shopify](https://tensorpass.app/docs/quickstart/shopify)
* [Web accounts for visitors without AI Wallet](https://tensorpass.app/docs/providers/web-accounts)
* [Use the AI SDK you already have](https://tensorpass.app/docs/guides/existing-sdks)
* [Expose your tools over MCP](https://tensorpass.app/docs/guides/mcp-tools)
* [Interface modules](https://tensorpass.app/docs/modules) and [Guards](https://tensorpass.app/docs/modules/guards)
* [Theming](https://tensorpass.app/docs/guides/theming)
* [Providers](https://tensorpass.app/docs/providers)
* [Wallet protocol](https://tensorpass.app/docs/protocol/wallet-provider)
* [Security model](https://tensorpass.app/docs/security)
* [Agent Skills and the docs MCP server for coding agents](https://tensorpass.app/docs/agents)
* [API reference](https://tensorpass.app/docs/reference/core)

## Contributing

A pull request from outside the maintainers is considered once two peers approved its latest commit, one with a technical review and one with a direction review, as [CONTRIBUTING.md](CONTRIBUTING.md#how-a-pull-request-gets-considered) says.

The [roadmap board](https://github.com/orgs/tensorpass/projects/1) lists the work open to contributors. Comment `/claim` on an issue before you build it, and build on an open pull request when one already answers the issue, as [Pick an issue](CONTRIBUTING.md#pick-an-issue) says.

[CONTRIBUTING.md](CONTRIBUTING.md) explains the set up, the layout, the rules the linter enforces and how a pull request is checked. The connectors live in the wallet, so a new AI provider is proposed through the [connector form](https://tensorpass.app/connectors/propose). The [code of conduct](CODE_OF_CONDUCT.md) applies to every space of the project.

Working on the repository needs Node.js 26 or later, and `npm ci` on an older Node.js stops with `EBADENGINE`. The published packages declare no Node.js version. Install the dependencies once with `npm ci`, then build before the tests:

```bash
npm ci              # install the dependencies
npm run build       # build every package
npm test            # unit tests
npm run lint
npm run typecheck
npm run dev         # the demo on port 4605
npm run brand -w @tensorpass/aiconnect-design -- <folder>   # the TensorPass logo files
```
  
## Security

Report a vulnerability in private to security@tensorpass.app. [SECURITY.md](SECURITY.md) describes the process.

## Licence

The SDK is open source under the Apache License, Version 2.0 ([LICENSE](LICENSE), with [NOTICE](NOTICE)). The licence covers the whole repository: `packages/`, where each of the four `@tensorpass` packages is published with its own copy of the two files, `apps/demo` and `integrations/wordpress`.

## AI models

Claude Sonnet 5.6: wrote the README changes

The names TensorPass, AI Connect and AI Wallet and the TensorPass mark are trademarks of TensorPass. As section 6 of the licence says, it grants no right to use them beyond naming the origin of the software.
