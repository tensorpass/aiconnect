// The stylesheets the elements and the loader give their shadow roots and the page, built once from their CSS
// text and shared by every element of the page. A constructed stylesheet is not an inline style, so a page whose
// Content Security Policy leaves 'unsafe-inline' out of style-src still applies it, where the browser blocks a
// <style> element a script adds and the module draws with no styles at all.

const sheets = new Map<string, CSSStyleSheet>();

export function sheetOf(css: string): CSSStyleSheet {
  let sheet = sheets.get(css);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    sheets.set(css, sheet);
  }
  return sheet;
}
