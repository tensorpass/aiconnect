// The stylesheets the scripts carry come in as modules whose text is the minified stylesheet, with each block the
// text repeats written once and no space after the colon of a custom property (bundles.ts). The loader carries the
// page's tokens, whose dark values tokens.css sets twice.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';
import { cssModule, stylesheetModule } from '../bundles.ts';

const textOf = async (source: string) => {
  const module = await import(`data:text/javascript,${encodeURIComponent(source)}`) as { default: string };
  return module.default;
};

test('a stylesheet module gives back its text, with a block the text repeats written once', async () => {
  const dark = '{--ink:#f3f4f6;--muted:#9aa0aa;--surface:#17181d;content:"\\201C`$\'"}';
  const css = `:root{--ink:#0b0d12}[data-theme=dark]${dark}@media(prefers-color-scheme:dark){[data-theme=auto]${dark}}`;
  const source = cssModule(css);
  assert.equal(source.split('--muted').length - 1, 1);
  assert.equal(await textOf(source), css);
  assert.equal(await textOf(cssModule(`${dark}${dark}`)), `${dark}${dark}`);
  assert.equal(await textOf(cssModule('a{b:c}a{b:c}')), 'a{b:c}a{b:c}');
  const braces = 'a{content:"{x}";color:#0b0d12;background:#f3f4f6}';
  assert.equal(await textOf(cssModule(`${braces}${braces}`)), `${braces}${braces}`);
  assert.equal(await textOf(cssModule('')), '');
});

const STYLESHEETS = ['../../design/tokens.css', '../../react/dist/styles.css', '../../react/dist/launchers.css',
  './host.css'];
const pathOf = (stylesheet: string) => fileURLToPath(new URL(stylesheet, import.meta.url));

for (const stylesheet of STYLESHEETS) {
  test(`${stylesheet} comes in as the text esbuild minifies it to, its custom properties unspaced`, async () => {
    const path = pathOf(stylesheet);
    const { code } = await transform(await readFile(path, 'utf8'), { loader: 'css', minify: true });
    const text = await textOf(await stylesheetModule(path));
    assert.equal(text, code.trim().replace(/([{;]--[\w-]+): /g, '$1:'));
    assert.equal(text.replace(/([{;]--[\w-]+):/g, '$1: '), code.trim());
  });
}

test('the tokens\' dark values come in once', async () => {
  const source = await stylesheetModule(pathOf(STYLESHEETS[0]));
  assert.equal(source.split('--aic-muted:#9aa0aa').length - 1, 1);
  assert.equal((await textOf(source)).split('--aic-muted:#9aa0aa').length - 1, 2);
});
