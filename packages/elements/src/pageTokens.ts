// The --aic-* tokens set on the page itself, once, by the first element or by the loader, as a stylesheet the
// document adopts, which a Content Security Policy without 'unsafe-inline' in style-src still applies. The
// browser places adopted stylesheets after the page's own, so the tokens sit in a cascade layer: the site's own
// values, set on :root or any ancestor of an element outside a layer, take precedence whatever their order and
// reach the elements' shadow roots by inheritance.

import tokens from '@tensorpass/aiconnect-design/tokens.css';
import { sheetOf } from './adoptedSheet.ts';

// The loader and the Web Components script are two bundles that each add the tokens, so the sheet carries a mark
// both read, where each bundle's own sheet object differs.
const TOKENS_MARK = Symbol.for('aiconnect-tokens');

type MarkedSheet = CSSStyleSheet & { [TOKENS_MARK]?: true };

export function addPageTokens(): void {
  if (document.adoptedStyleSheets.some((sheet: MarkedSheet) => sheet[TOKENS_MARK])) {
    return;
  }
  const sheet: MarkedSheet = sheetOf(`@layer aiconnect-tokens{${tokens}}`);
  sheet[TOKENS_MARK] = true;
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}
