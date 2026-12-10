// The web addresses a piece of CSS can make the browser fetch: the argument of each url(), and each string,
// since @import, image-set(), image() and src() take a string as the address they load. A style attribute or
// a <style> element of the answer, drawn by a site that renders the answer's HTML, would load them by itself,
// carrying the conversation to the server they name.
//
// CSS escapes are decoded as CSS Syntax 3 decodes them, so `\2f\2f evil.example` reads as `//evil.example`
// and `u\72l(` as `url(`. The reading does not follow CSS's grammar: it reads a url() and a string wherever one
// starts, inside a comment or another string too, so no arrangement of comments, quotes or escapes hides one.
// A string that is no address, such as a font's name, resolves as a path of the page and passes, and only an
// address the browser would fetch over the network, http or https, is given.

export interface CssAddress {
  value: string;
  // Where the address ends in the CSS: the index of the character that closes it, or the CSS's length when
  // nothing closed it yet.
  end: number;
}

// Resolves an address the way the page does, only to read its scheme: a path or a `//host` takes the page's
// own, which is http or https.
const ANY_PAGE = 'https://page.invalid';
const LINE_BREAK = /[\n\r\f]/;
const CSS_SPACE = /[\t\n\r\f ]/;
const HEX_DIGIT = /[\da-f]/i;

interface Escape {
  character: string;
  next: number;
}

// The escape whose backslash is at `at`: up to six hex digits and one space after them, or one character.
// A backslash before a line break escapes nothing and stays a backslash.
function cssEscape(css: string, at: number): Escape {
  let end = at + 1;
  while (end < css.length && end - at <= 6 && HEX_DIGIT.test(css[end])) {
    end += 1;
  }
  if (end > at + 1) {
    const code = Number.parseInt(css.slice(at + 1, end), 16);
    const valid = code !== 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
    const space = css.startsWith('\r\n', end) ? 2 : Number(CSS_SPACE.test(css[end] ?? ''));
    return { character: String.fromCodePoint(valid ? code : 0xfffd), next: end + space };
  }
  if (at + 1 >= css.length) {
    return { character: '�', next: at + 1 };
  }
  if (LINE_BREAK.test(css[at + 1])) {
    return { character: '\\', next: at + 1 };
  }
  const character = String.fromCodePoint(css.codePointAt(at + 1) ?? 0xfffd);
  return { character, next: at + 1 + character.length };
}

// The length of a line break that a backslash at `at` escapes, which a string drops, or 0.
function escapedLineBreak(css: string, at: number): number {
  if (css[at] !== '\\' || !LINE_BREAK.test(css[at + 1] ?? '')) {
    return 0;
  }
  return css.startsWith('\r\n', at + 1) ? 3 : 2;
}

// The text of a string written between `from` and `to`, its escapes decoded.
function stringText(css: string, from: number, to: number): string {
  let text = '';
  for (let at = from; at < to;) {
    const dropped = escapedLineBreak(css, at);
    if (dropped) {
      at += dropped;
    } else if (css[at] === '\\') {
      const escape = cssEscape(css, at);
      text += escape.character;
      at = escape.next;
    } else {
      text += css[at];
      at += 1;
    }
  }
  return text;
}

// Whether `character` makes an unquoted url() a bad url, which the browser does not fetch (CSS Syntax 3, 4.3.6):
// a quote, an opening parenthesis or a non-printable character.
function makesBadUrl(character: string): boolean {
  const code = character.charCodeAt(0);
  return character === '"' || character === '\'' || character === '(' || code <= 0x08 || code === 0x0b
    || (code >= 0x0e && code <= 0x1f) || code === 0x7f;
}

const skipSpaces = (css: string, from: number) => {
  let at = from;
  while (CSS_SPACE.test(css[at] ?? '')) {
    at += 1;
  }
  return at;
};

// The unquoted address of a url() whose argument starts at `from`, read as CSS reads a url token, or null for a
// bad url. Each one ends at the next parenthesis, opening or closing, so the reads never overlap.
function unquotedUrl(css: string, from: number): CssAddress | null {
  let value = '';
  let at = from;
  for (; at < css.length && css[at] !== ')'; at += 1) {
    if (CSS_SPACE.test(css[at])) {
      const after = skipSpaces(css, at);
      return after >= css.length || css[after] === ')' ? { value, end: after } : null;
    }
    if (makesBadUrl(css[at]) || escapedLineBreak(css, at)) {
      return null;
    }
    const escape = css[at] === '\\' ? cssEscape(css, at) : { character: css[at], next: at + 1 };
    value += escape.character;
    at = escape.next - 1;
  }
  return { value, end: at };
}

// Whether the browser would fetch `value` over the network.
function fetched(value: string): boolean {
  try {
    const { protocol } = new URL(value, ANY_PAGE);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

// What one pass over the CSS finds: the unquoted url() addresses, each quote that no backslash escapes with
// the line break before it, the quotes that open a url()'s address, and where a reading of a longer CSS must
// start again: at the `url` of a url() still open, or at the last three characters, whose decoding and the
// `url` they may spell can change with the characters after them.
interface CssScan {
  urls: CssAddress[];
  quotes: { at: number; lineBreakBefore: number }[];
  urlQuotes: Set<number>;
  lastLineBreak: number;
  resume: number;
}

// The last three characters read, escapes decoded, in lower case, and where each of them starts.
interface Name {
  letters: string;
  starts: number[];
}

function scanCss(css: string): CssScan {
  const scan: CssScan = { urls: [], quotes: [], urlQuotes: new Set(), lastLineBreak: -1, resume: css.length };
  const name: Name = { letters: '', starts: [] };
  for (let at = 0; at < css.length;) {
    const next = readCharacter(css, at, name, scan);
    name.starts.push(at);
    name.starts.splice(0, name.starts.length - 3);
    at = next;
  }
  scan.resume = Math.min(scan.resume, name.starts[0] ?? 0);
  return scan;
}

// Reads the character at `at`, an escape or a line break a backslash escapes, into `name`, and returns where
// the next one starts.
function readCharacter(css: string, at: number, name: Name, scan: CssScan): number {
  // A line break a backslash escapes continues a string, so it ends no string.
  const dropped = escapedLineBreak(css, at);
  if (dropped) {
    name.letters = '';
    return at + dropped;
  }
  const escape = css[at] === '\\' ? cssEscape(css, at) : null;
  if (escape) {
    name.letters = (name.letters + escape.character.toLowerCase()).slice(-3);
    return escape.next;
  }
  if (css[at] === '(' && name.letters === 'url') {
    const start = skipSpaces(css, at + 1);
    const url = css[start] === '"' || css[start] === '\'' ? null : unquotedUrl(css, start);
    scan.urls.push(...(url ? [url] : []));
    scan.urlQuotes.add(start);
    scan.resume = url && url.end >= css.length ? Math.min(scan.resume, name.starts[0]) : scan.resume;
  }
  if (css[at] === '"' || css[at] === '\'') {
    scan.quotes.push({ at, lineBreakBefore: scan.lastLineBreak });
  }
  scan.lastLineBreak = LINE_BREAK.test(css[at]) ? at : scan.lastLineBreak;
  name.letters = (name.letters + css[at].toLowerCase()).slice(-3);
  return at + 1;
}

// The strings of the CSS: from each quote to the next of the same kind, or to the end of the CSS. A line break
// between them ends the string as a bad string, which loads nothing. Each quote's string is read to the next
// quote of its kind, so the strings of one kind never overlap.
function cssStrings(css: string, scan: CssScan, quoteOpens: (at: number) => boolean): CssAddress[] {
  const strings: CssAddress[] = [];
  const nextOfKind = new Map<string, CssScan['quotes'][number]>();
  for (const quote of scan.quotes.toReversed()) {
    const close = nextOfKind.get(css[quote.at]);
    nextOfKind.set(css[quote.at], quote);
    if (quoteOpens(quote.at) && (close?.lineBreakBefore ?? scan.lastLineBreak) < quote.at) {
      const end = close?.at ?? css.length;
      strings.push({ value: stringText(css, quote.at + 1, end), end });
    }
  }
  return strings.reverse();
}

// The addresses `css` would fetch, and where a reading of a longer CSS that starts with this one resumes: at the
// last quote of a kind, whose string runs on while no line break follows it, or where `scanCss` must start again.
// Everything before it reads the same in the longer CSS. A style attribute or element gives its strings too,
// while another attribute, such as an SVG `fill`, gives its url() alone.
export function readCss(css: string, withStrings = true): { addresses: CssAddress[]; resume: number } {
  const scan = scanCss(css);
  const strings = cssStrings(css, scan, (at) => withStrings || scan.urlQuotes.has(at));
  const lastOfKind = new Map(scan.quotes.map((quote) => [css[quote.at], quote.at]));
  const openStrings = [...lastOfKind.values()].filter((at) => at > scan.lastLineBreak);
  return {
    addresses: [...scan.urls, ...strings].filter((item) => fetched(item.value)),
    resume: Math.min(scan.resume, ...openStrings),
  };
}

export function cssAddresses(css: string, withStrings = true): CssAddress[] {
  return readCss(css, withStrings).addresses;
}
