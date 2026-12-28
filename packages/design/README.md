# @tensorpass/aiconnect-design

Shared design assets for TensorPass AI Connect, AI Wallet and tensorpass.app.

## Installation

    npm install @tensorpass/aiconnect-design

## Design tokens

Import the shared CSS variables into your application:

    @import '@tensorpass/aiconnect-design/tokens.css';

The stylesheet provides typography, colours, surfaces, borders, sizing, shadows
and layering tokens. It supports light, dark and automatic themes through
the `data-aic-theme` attribute.

## Key-card colours

Import from `@tensorpass/aiconnect-design/card-tints`.

- `CardTint`: describes a card's surface, text and glow colours.
- `AUTO_TINT`: the automatic-selection card tint.
- `tintOf(providerId)`: returns a provider's tint, or a neutral fallback
  for an unknown provider.

## Room-meter colours

Import from `@tensorpass/aiconnect-design/room-color`.

- `roomColor(room)`: returns an interpolated RGB colour from red through
  orange to green. The input is clamped between 0 and 1.
- `roomLevel(room)`: returns `little`, `some` or `plenty`.
  The thresholds are below 0.25, 0.25–0.59 and 0.6 or above.

## Brand mark

Import from `@tensorpass/aiconnect-design/brand-mark`.

This module exports the TensorPass brand colours and mark geometry, together
with utilities for theme-aware colours and SVG generation:

- `BRAND_INK`, `BRAND_CYAN`, `BRAND_WHITE`
- `MARK_GRID`, `MARK_CELLS`, `MARK_PATH_CELLS`
- `MARK_PATH_STROKE`, `MARK_PATH_WIDTH`
- `markCellColor()`, `markShapes()`, `markSvg()`
- `adaptiveMarkSvg()`, `appIconSvg()`, `bimiSvg()`

It also exports the `MarkTheme`, `MarkSvgOptions` and `AppIconOptions` types.

## Provider marks

Import from `@tensorpass/aiconnect-design/provider-marks`.

This module exports the provider and browser marks used across TensorPass
interfaces, including ChatGPT, Claude, Gemini, Grok, DeepSeek, Mistral,
OpenRouter, Qwen, Kimi, NVIDIA, Perplexity and Chrome.

## Package exports

| Import path | Purpose |
| --- | --- |
| `@tensorpass/aiconnect-design/tokens.css` | CSS design tokens |
| `@tensorpass/aiconnect-design/card-tints` | Key-card colours |
| `@tensorpass/aiconnect-design/room-color` | Room-meter colours |
| `@tensorpass/aiconnect-design/brand-mark` | TensorPass brand mark |
| `@tensorpass/aiconnect-design/provider-marks` | Provider and browser marks |

The React package already installs this package as a dependency, so applications
using `@tensorpass/aiconnect-react` do not need to install it separately.

## License

Apache License 2.0. The names AI Connect, AI Wallet and TensorPass, and the
TensorPass mark, are not licensed by that license.
