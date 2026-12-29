# @tensorpass/aiconnect-design

The design tokens and marks shared by the AI Connect connect window, the AI Wallet browser extension, the TensorPass app and https://tensorpass.app: `tokens.css`, the TensorPass mark (`brand-mark`), the providers' marks (`provider-marks`), the key card colours (`card-tints`) and the room meter's colours (`room-color`). `@tensorpass/aiconnect-react` installs it, so a site does not add it by hand.

## Use `tokens.css`

`tokens.css` sets the `--aic-*` custom properties on `:root`. A page that draws an interface of its own with them imports the file, then sets the tokens it changes:

```css
@import '@tensorpass/aiconnect-design/tokens.css';

:root {
  --aic-accent: #6b21a8;
  --aic-accent-ink: #ffffff;
  --aic-radius: 12px;
}

.order-button {
  border-radius: var(--aic-radius);
  background: var(--aic-accent);
  color: var(--aic-accent-ink);
}
```

`@tensorpass/aiconnect-react/styles.css` and `parts.css` already hold the tokens, so a page that loads one of them leaves the import out and sets its own values in a stylesheet loaded after it. A token set on another ancestor of the connect window or of a module, in place of `:root`, changes what is inside that ancestor alone.

## Light and dark

The light values apply by default. An element with `data-aic-theme="dark"` takes the dark ones, and one with `data-aic-theme="auto"` follows the system setting. To change a token that has a dark value, set it for each theme the page uses:

```css
:root {
  --aic-accent: #6b21a8;
  --aic-accent-ink: #ffffff;
}

[data-aic-theme='dark'] {
  --aic-accent: #d8b4fe;
  --aic-accent-ink: #1e0a33;
}

@media (prefers-color-scheme: dark) {
  [data-aic-theme='auto'] {
    --aic-accent: #d8b4fe;
    --aic-accent-ink: #1e0a33;
  }
}
```

## Tokens

The last column says which tokens have a dark value of their own. The others keep one value in both themes.

| Token | What it sets | Dark value |
| --- | --- | --- |
| `--aic-font` | The font of the connect window and the modules. By default they inherit the page's. | No |
| `--aic-mono` | The monospaced font of code, model names, tool names and the dictation time. | No |
| `--aic-ink` | The colour of the main text. | Yes |
| `--aic-muted` | The colour of secondary text and quiet icons. | Yes |
| `--aic-surface` | The background of the connect window, the panel, the popup and the inline chat. | Yes |
| `--aic-ground` | The background of the full page chat, and of the cards and round buttons set on a surface. | Yes |
| `--aic-border` | The colour of borders and dividers. | Yes |
| `--aic-accent` | The background of the main buttons, such as connect, send and the floating chat button. | Yes |
| `--aic-accent-ink` | The colour of the text and icons on `--aic-accent`. | Yes |
| `--aic-cyan` | The colour of live activity: the connection's ring, a running tool, the caret of an answer and the dictation bars. | No |
| `--aic-cyan-soft` | The softer cyan of the rings' lines, of the border of the disc inside a ring and of the dictation bars while they wait. | No |
| `--aic-cyan-faint` | The faintest cyan: selected text, the glow around a focused question box and the rings at rest. | Yes |
| `--aic-halo` | The pale halo around the connection's disc, and the background behind tool and file icons. | Yes |
| `--aic-chip` | The background of the connection's disc and of the round chips that hold the providers' marks. | No |
| `--aic-chip-ink` | The colour of the mark inside the connection's disc. | No |
| `--aic-stripe` | The colour of the magnetic stripe on the small key card beside the account's name. | Yes |
| `--aic-danger` | The colour of errors, failed tools and refused files. | Yes |
| `--aic-focus` | The colour of the keyboard focus outline, of a focused question box's border and of file icons. | Yes |
| `--aic-field-edge` | The border colour of fields, the question box, the search bar and secondary buttons. | Yes |
| `--aic-backdrop` | The colour laid over the page behind the connect window and an enlarged image. | Yes |
| `--aic-shadow` | The shadow of the connect window, the panel, the popup and an enlarged image. | Yes |
| `--aic-radius` | The corner radius of the connect window, the popup and the inline chat, and 6 px less, that of the zone a file is dropped on. | No |
| `--aic-width` | The largest width of the connect window. | No |
| `--aic-panel-width` | The largest width of the side panel. | No |
| `--aic-popup-width` | The largest width of the popup. | No |
| `--aic-popup-height` | The largest height of the popup. | No |
| `--aic-inline-height` | The height of the inline chat. | No |
| `--aic-page-width` | The largest width of the conversation's column in the full page chat. | No |
| `--aic-layer` | The `z-index` of the floating button, which sits one below it, and the base of the enlarged image's. A browser without popovers places the panel, the popup and the full page chat with it too. | No |

## Licence

Apache License 2.0. The names AI Connect, AI Wallet and TensorPass and the TensorPass mark are not licensed.
