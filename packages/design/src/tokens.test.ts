// The --aic-* colour tokens of tokens.css stay readable: each text, focus and field border token keeps the WCAG
// contrast it needs against the surfaces it sits on, in the light theme, the dark one and the dark one that
// data-aic-theme="auto" takes from the system.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8');

// WCAG 2.2: 4.5 to 1 for text (1.4.3), 3 to 1 for focus rings, field borders and icons (1.4.11).
const TEXT = 4.5;
const GRAPHIC = 3;

// Each foreground token, the surfaces the modules and the connect window draw it on, and its threshold.
// --aic-border and --aic-cyan are left out: the border only separates areas, and cyan marks the live
// connection and the brand next to a word that says the same.
const PAIRS: ReadonlyArray<readonly [string, ReadonlyArray<string>, number]> = [
  ['ink', ['surface', 'ground', 'halo'], TEXT],
  ['muted', ['surface', 'ground', 'halo'], TEXT],
  ['danger', ['surface', 'ground'], TEXT],
  ['accent-ink', ['accent'], TEXT],
  ['chip-ink', ['chip'], TEXT],
  ['focus', ['surface', 'ground'], GRAPHIC],
  ['field-edge', ['surface', 'ground'], GRAPHIC],
];

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `tokens.css has no ${selector} block`);
  return css.slice(start, css.indexOf('}', start));
}

function hexTokens(body: string): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const [, name, hex] of body.matchAll(/--aic-([a-z-]+):\s*(#[0-9a-f]{6});/gi)) {
    tokens.set(name, hex);
  }
  return tokens;
}

// A theme block only overrides some tokens, so the light ones show through where it sets none.
const light = hexTokens(block(':root'));
const themes = new Map([
  ['light', light],
  ['dark', new Map([...light, ...hexTokens(block("[data-aic-theme='dark']"))])],
  ['auto (dark system)', new Map([...light, ...hexTokens(block("[data-aic-theme='auto']"))])],
]);

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
  const [red, green, blue] = channels.map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string): number {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

test('the contrast ratio follows the WCAG formula', () => {
  assert.equal(contrast('#000000', '#ffffff'), 21);
  assert.equal(contrast('#777777', '#777777'), 1);
  assert.equal(Math.round(contrast('#767676', '#ffffff') * 100) / 100, 4.54);
});

for (const [theme, tokens] of themes) {
  test(`every text, focus and field border token is readable on its surfaces in the ${theme} theme`, () => {
    const failures: string[] = [];
    for (const [foreground, surfaces, needed] of PAIRS) {
      for (const surface of surfaces) {
        const front = tokens.get(foreground);
        const back = tokens.get(surface);
        assert.ok(front && back, `--aic-${foreground} or --aic-${surface} is not a six digit hex colour`);
        const ratio = contrast(front, back);
        if (ratio < needed) {
          const pair = `--aic-${foreground} ${front} on --aic-${surface} ${back}`;
          failures.push(`${pair}: ${ratio.toFixed(2)} to 1, needs ${needed}`);
        }
      }
    }
    assert.deepEqual(failures, []);
  });
}
