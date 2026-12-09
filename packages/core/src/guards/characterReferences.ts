// HTML character references decoded as the browser decodes them in an attribute's value (HTML, 13.2.5.72 to
// 13.2.5.80): named ones such as `&sol;`, decimal ones such as `&#47;` and hex ones such as `&#x2F;`, each with
// or without its semicolon where the spec allows it. A site that renders the answer's HTML or Markdown hands
// such a value to the browser, which decodes `&#x2F;&#x2F;evil.example` into `//evil.example` before it
// follows the link, so the guard reads the address the browser will read.

// The named references whose characters are all ASCII, from the 2,231 of https://html.spec.whatwg.org/entities.json,
// with and without their semicolon as the table lists them. Only an ASCII character changes how an address is
// read: its scheme, its slashes, its host and its separators are all ASCII, and the URL parser keeps any other
// character as part of the host, path or query it stands in. A reference left out here stays as written, so
// the guard reads it as text where the browser reads a letter of another script, and judges the same scheme,
// host and path. A longer reference the browser would match, such as `&ltimes;`, starts with letters a
// shorter one here lacks a semicolon for, and in an attribute those stay as written too.
const ASCII_REFERENCES: Record<string, string> = {
  'AMP': '&', 'AMP;': '&', 'DiacriticalGrave;': '`', 'GT': '>', 'GT;': '>', 'Hat;': '^', 'LT': '<', 'LT;': '<',
  'NewLine;': '\n', 'QUOT': '"', 'QUOT;': '"', 'Tab;': '\t', 'UnderBar;': '_', 'VerticalLine;': '|', 'amp': '&',
  'amp;': '&', 'apos;': '\'', 'ast;': '*', 'bsol;': '\\', 'colon;': ':', 'comma;': ',', 'commat;': '@',
  'dollar;': '$', 'equals;': '=', 'excl;': '!', 'fjlig;': 'fj', 'grave;': '`', 'gt': '>', 'gt;': '>', 'lbrace;': '{',
  'lbrack;': '[', 'lcub;': '{', 'lowbar;': '_', 'lpar;': '(', 'lsqb;': '[', 'lt': '<', 'lt;': '<', 'midast;': '*',
  'num;': '#', 'percnt;': '%', 'period;': '.', 'plus;': '+', 'quest;': '?', 'quot': '"', 'quot;': '"',
  'rbrace;': '}', 'rbrack;': ']', 'rcub;': '}', 'rpar;': ')', 'rsqb;': ']', 'semi;': ';', 'sol;': '/',
  'verbar;': '|', 'vert;': '|',
};
// The longest name of the table, with its semicolon.
const LONGEST_NAME = Math.max(...Object.keys(ASCII_REFERENCES).map((name) => name.length));

// What a numeric reference to a C1 control stands for (HTML, 13.2.5.80), as windows-1252 reads the byte.
const C1_REPLACEMENTS: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6,
  0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c,
  0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a,
  0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178,
};
const REPLACEMENT_CHARACTER = 0xfffd;
const ALPHANUMERIC = /[\da-z]/i;
const HEX_DIGIT = /^[\da-f]$/i;
const DECIMAL_DIGIT = /^\d$/;

interface Decoded {
  text: string;
  next: number;
}

// The character a numeric reference stands for: the replacement character for zero, a surrogate or a number
// past Unicode, the windows-1252 character for a C1 control, and the number itself otherwise.
function numericCharacter(code: number): string {
  if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
    return String.fromCodePoint(REPLACEMENT_CHARACTER);
  }
  return String.fromCodePoint(C1_REPLACEMENTS[code] ?? code);
}

// `&#…` at `at`. Without a digit, the characters stay as written. The number is read digit by digit and held
// once it passes Unicode, so leading zeros, as in `&#0000047;`, count for nothing, as in the browser.
function numericReference(text: string, at: number): Decoded {
  const hex = text[at + 2] === 'x' || text[at + 2] === 'X';
  const base = hex ? 16 : 10;
  const from = at + (hex ? 3 : 2);
  let code = 0;
  let end = from;
  for (let digit = digitValue(text[end], base); digit !== -1; digit = digitValue(text[end], base)) {
    code = Math.min(code * base + digit, 0x110000);
    end += 1;
  }
  if (end === from) {
    return { text: text.slice(at, from), next: from };
  }
  return { text: numericCharacter(code), next: text[end] === ';' ? end + 1 : end };
}

// The value of a digit in `base`, or -1 when `character` is none.
function digitValue(character: string | undefined, base: number): number {
  if (character === undefined || !(base === 16 ? HEX_DIGIT : DECIMAL_DIGIT).test(character)) {
    return -1;
  }
  return Number.parseInt(character, base);
}

// `&name` at `at`: the longest name of the table that the text starts with. In an attribute, a name read without
// its semicolon and followed by `=` or a letter or digit stays as written, as `&copy=1` in a query does.
function namedReference(text: string, at: number, inAttribute: boolean): Decoded {
  for (let length = Math.min(LONGEST_NAME, text.length - at - 1); length > 0; length -= 1) {
    const name = text.slice(at + 1, at + 1 + length);
    const characters = ASCII_REFERENCES[name];
    if (characters === undefined) {
      continue;
    }
    const after = text[at + 1 + length] ?? '';
    if (inAttribute && !name.endsWith(';') && (after === '=' || ALPHANUMERIC.test(after))) {
      return { text: '&', next: at + 1 };
    }
    return { text: characters, next: at + 1 + length };
  }
  return { text: '&', next: at + 1 };
}

// `text` with its character references decoded, as the browser decodes an attribute's value, or text outside
// any tag when `inAttribute` is false.
export function decodeCharacterReferences(text: string, inAttribute = true): string {
  let decoded = '';
  let cursor = 0;
  for (let at = text.indexOf('&'); at !== -1; at = text.indexOf('&', cursor)) {
    const reference = text[at + 1] === '#' ? numericReference(text, at) : namedReference(text, at, inAttribute);
    decoded += text.slice(cursor, at) + reference.text;
    cursor = reference.next;
  }
  return decoded + text.slice(cursor);
}
