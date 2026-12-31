// CommonMark 0.31.2 §6.2 emphasis and strong emphasis for runs of `*` on one line of an answer. The inline reader
// (answerInline.ts) tokenizes escapes, images, links, code spans, `<br>`, autolinks and bare addresses first, and
// hands the plain text, the atomic runs and the unescaped `*` runs between them to `createTokenStream`. Each `*` run
// is classified as left-flanking and right-flanking from the characters right before and right after it in the source
// line, then paired in linear time with CommonMark's delimiter stack and its six `openersBottom` bounds.

import type { InlineRun } from './answerInline.ts';

export const ASTERISK = 0x2a;
// Deeply nested emphasis runs (such as thousands of `*` on each side of a word) stop wrapping past EMPHASIS_DEPTH
// levels and keep their outer asterisks as plain text, as quotations stop at QUOTE_DEPTH in answerMarkdown.ts, so
// recursive walks over the blocks (textDirection.ts, keepAllowedLinks and React rendering) never exhaust the stack.
const EMPHASIS_DEPTH = 16;

// CommonMark 0.31.2 §2.1 character classes for flanking delimiter runs: Unicode whitespace (`Zs` and ASCII spaces,
// with the start and the end of a line counting as whitespace) and Unicode punctuation (`P` and `S`), with a table
// for ASCII so common lines allocate and test no regex.
const CHAR_OTHER = 0;
const CHAR_SPACE = 1;
const CHAR_PUNCT = 2;
const UNICODE_SPACE = /^[\p{Zs}\t\n\f\r]$/u;
const UNICODE_PUNCT = /^[\p{P}\p{S}]$/u;
// Chinese, Japanese and Korean write no space around bold labels or quoted titles (`**重点：**内容`, `请看*《海底两万里》*这本书`),
// and Hebrew and Arabic attach prefix letters (`ה`, `ו`, `ב`, `ל`, `و`, `ف`, ...) to a quoted title with no space
// (`ה**"מדריך"**`, `و**«بيرانيزي»**`), all among the five built-in languages: a run after a CJK, Hebrew or Arabic
// letter may open before an opening bracket or quote, and a run after punctuation may close before a CJK character,
// while `100 元*，200 元*。` and `فنادق 3*، 4* و 5*` still stay text.
const DENSE_LETTER = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]$/u;
const PREFIX_LETTER = /^[\p{Script=Hebrew}\p{Script=Arabic}]$/u;
const OPENING_MARK = /^[\p{Ps}\p{Pi}"'\u05f4]$/u;
const ASCII_KIND = new Uint8Array(128);
for (let code = 0; code < 128; code += 1) {
  const ch = String.fromCharCode(code);
  ASCII_KIND[code] = UNICODE_SPACE.test(ch) ? CHAR_SPACE : (UNICODE_PUNCT.test(ch) ? CHAR_PUNCT : CHAR_OTHER);
}

// One piece of a tokenized line: plain text (or unmatched asterisks, which join the plain text next to them), an
// atomic inline run (an escape, an image's description, `<br>`, code, a link, `em` or `strong`), or an asterisk
// delimiter run still on the emphasis stack.
interface TokenNode {
  id: number;
  plain?: string;
  run?: InlineRun;
  depth: number;
  count: number;
  origCount: number;
  canOpen: boolean;
  canClose: boolean;
  prev: TokenNode | null;
  next: TokenNode | null;
  prevDelim: TokenNode | null;
  nextDelim: TokenNode | null;
}

export interface TokenStream {
  head: TokenNode;
  tail: TokenNode;
  delimTail: TokenNode | null;
  nextId: number;
}

function charKindOf(ch: string): number {
  return UNICODE_SPACE.test(ch) ? CHAR_SPACE : (UNICODE_PUNCT.test(ch) ? CHAR_PUNCT : CHAR_OTHER);
}

function charBefore(text: string, at: number): string {
  if (at === 0) {
    return '';
  }
  const code = text.charCodeAt(at - 1);
  if (code < 128) {
    return text[at - 1];
  }
  const pair = code >= 0xdc00 && code <= 0xdfff && at >= 2
    && text.charCodeAt(at - 2) >= 0xd800 && text.charCodeAt(at - 2) <= 0xdbff;
  return pair ? text.slice(at - 2, at) : text[at - 1];
}

function charAfter(text: string, end: number): string {
  if (end >= text.length) {
    return '';
  }
  const code = text.charCodeAt(end);
  return code < 128 ? text[end] : String.fromCodePoint(text.codePointAt(end)!);
}

function kindOf(ch: string): number {
  if (!ch) {
    return CHAR_SPACE;
  }
  const code = ch.charCodeAt(0);
  return code < 128 ? ASCII_KIND[code] : charKindOf(ch);
}

function isDenseLetter(ch: string): boolean {
  return ch.length > 0 && ch.charCodeAt(0) >= 0x1100 && DENSE_LETTER.test(ch);
}

function opensAttachedQuote(left: string, right: string): boolean {
  if (!left || left.charCodeAt(0) < 0x0590 || !OPENING_MARK.test(right)) {
    return false;
  }
  return isDenseLetter(left) || PREFIX_LETTER.test(left);
}

function makeNode(id: number, fields: Partial<TokenNode> = {}): TokenNode {
  return {
    id, depth: 0, count: 0, origCount: 0, canOpen: false, canClose: false,
    prev: null, next: null, prevDelim: null, nextDelim: null, ...fields,
  };
}

export function createTokenStream(): TokenStream {
  const head = makeNode(-1);
  return { head, tail: head, delimTail: null, nextId: 0 };
}

function pushNode(stream: TokenStream, fields: Partial<TokenNode>): void {
  const node = makeNode(stream.nextId, fields);
  stream.nextId += 1;
  node.prev = stream.tail;
  stream.tail.next = node;
  stream.tail = node;
  if (node.count > 0 && (node.canOpen || node.canClose)) {
    node.prevDelim = stream.delimTail;
    if (stream.delimTail) {
      stream.delimTail.nextDelim = node;
    }
    stream.delimTail = node;
  }
}

export function pushPlain(stream: TokenStream, plain: string): void {
  pushNode(stream, { plain });
}

export function pushRun(stream: TokenStream, run: InlineRun): void {
  pushNode(stream, { run });
}

// CommonMark §6.2 flanking rules for a maximal contiguous run of `*` starting at `at`, with CJK unspaced punctuation.
export function pushAsteriskRun(stream: TokenStream, text: string, at: number): number {
  let end = at;
  while (text.charCodeAt(end) === ASTERISK) {
    end += 1;
  }
  const left = charBefore(text, at);
  const right = charAfter(text, end);
  const before = kindOf(left);
  const after = kindOf(right);
  const cjkOpen = opensAttachedQuote(left, right);
  const cjkClose = before === CHAR_PUNCT && isDenseLetter(right);
  const canOpen = after !== CHAR_SPACE && (after !== CHAR_PUNCT || before !== CHAR_OTHER || cjkOpen);
  const canClose = before !== CHAR_SPACE && (before !== CHAR_PUNCT || after !== CHAR_OTHER || cjkClose);
  const count = end - at;
  pushNode(stream, { count, origCount: count, canOpen, canClose });
  return end;
}

function unlinkDelim(stream: TokenStream, node: TokenNode): void {
  if (node.prevDelim) {
    node.prevDelim.nextDelim = node.nextDelim;
  }
  if (node.nextDelim) {
    node.nextDelim.prevDelim = node.prevDelim;
  } else {
    stream.delimTail = node.prevDelim;
  }
  node.prevDelim = null;
  node.nextDelim = null;
}

function unlinkToken(stream: TokenStream, node: TokenNode): void {
  if (node.prev) {
    node.prev.next = node.next;
  }
  if (node.next) {
    node.next.prev = node.prev;
  } else {
    stream.tail = node.prev!;
  }
}

// CommonMark §6.2 rule 9 and rule 10: when either run can both open and close, the sum of their original lengths may
// be a multiple of 3 only when both original lengths are multiples of 3.
function canMatchEmphasis(opener: TokenNode, closer: TokenNode): boolean {
  if (!opener.canOpen) {
    return false;
  }
  if ((opener.canClose || closer.canOpen) && (opener.origCount + closer.origCount) % 3 === 0) {
    return opener.origCount % 3 === 0 && closer.origCount % 3 === 0;
  }
  return true;
}

function collectBetween(after: TokenNode, before: TokenNode | null): { runs: InlineRun[]; depth: number } {
  const runs: InlineRun[] = [];
  let depth = 0;
  let mergeable = false;
  for (let node = after.next; node !== null && node !== before; node = node.next) {
    if (node.depth > depth) {
      depth = node.depth;
    }
    const plain = node.count > 0 ? '*'.repeat(node.count) : node.plain;
    if (plain !== undefined) {
      if (mergeable) {
        (runs.at(-1) as { kind: 'text'; text: string }).text += plain;
      } else if (plain.length > 0) {
        runs.push({ kind: 'text', text: plain });
        mergeable = true;
      }
    } else if (node.run) {
      runs.push(node.run);
      mergeable = false;
    }
  }
  return { runs, depth };
}

function capDepthAt(stream: TokenStream, opener: TokenNode, closer: TokenNode): TokenNode | null {
  closer.prevDelim = null;
  if (opener.count === 0) {
    unlinkToken(stream, opener);
  }
  const next = closer.nextDelim;
  if (closer.count === 0) {
    unlinkDelim(stream, closer);
    unlinkToken(stream, closer);
  } else if (!closer.canOpen) {
    unlinkDelim(stream, closer);
  }
  return next;
}

function wrapMatchedEmphasis(stream: TokenStream, opener: TokenNode, closer: TokenNode): TokenNode | null {
  const both = opener.count >= 2 && closer.count >= 2;
  const use = both && (opener.count % 2 === 0 || closer.count % 2 === 0) ? 2 : 1;
  const inner = collectBetween(opener, closer);
  if (inner.depth >= EMPHASIS_DEPTH) {
    return capDepthAt(stream, opener, closer);
  }
  const depth = inner.depth + 1;
  const run: InlineRun = { kind: use === 2 ? 'strong' : 'em', runs: inner.runs };
  const wrapped = makeNode(stream.nextId, { run, depth, prev: opener, next: closer });
  stream.nextId += 1;
  opener.next = wrapped;
  closer.prev = wrapped;
  opener.nextDelim = closer;
  closer.prevDelim = opener;
  opener.count -= use;
  closer.count -= use;
  if (depth >= EMPHASIS_DEPTH) {
    return capDepthAt(stream, opener, closer);
  }
  if (opener.count === 0) {
    unlinkDelim(stream, opener);
    unlinkToken(stream, opener);
  }
  if (closer.count > 0) {
    return closer;
  }
  const next = closer.nextDelim;
  unlinkDelim(stream, closer);
  unlinkToken(stream, closer);
  return next;
}

// Pairs the asterisk runs of the current line in linear time, with CommonMark's six `openersBottom` bounds so no
// unmatched closer scans the same earlier delimiters twice.
export function resolveEmphasis(stream: TokenStream): void {
  let first = stream.delimTail;
  while (first?.prevDelim) {
    first = first.prevDelim;
  }
  const openersBottom = [-1, -1, -1, -1, -1, -1];
  let closer = first;
  while (closer) {
    if (!closer.canClose) {
      closer = closer.nextDelim;
      continue;
    }
    const slot = (closer.origCount % 3) * 2 + (closer.canOpen ? 1 : 0);
    let opener = closer.prevDelim;
    while (opener && opener.id > openersBottom[slot] && !canMatchEmphasis(opener, closer)) {
      opener = opener.prevDelim;
    }
    if (opener && opener.id > openersBottom[slot]) {
      closer = wrapMatchedEmphasis(stream, opener, closer);
      continue;
    }
    openersBottom[slot] = closer.prevDelim ? closer.prevDelim.id : -1;
    const next = closer.nextDelim;
    if (!closer.canOpen) {
      unlinkDelim(stream, closer);
    }
    closer = next;
  }
  stream.delimTail = null;
}

export function finishRuns(stream: TokenStream): InlineRun[] {
  resolveEmphasis(stream);
  return collectBetween(stream.head, null).runs;
}
