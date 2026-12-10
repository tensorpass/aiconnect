// The text the injection patterns read, and the letters they share with it. A question is read twice, as typed
// and in this form: invisible characters removed, letters folded to their compatibility form, Arabic script
// letters a keyboard writes two ways written one way, and digits used as letters inside words read as letters.

const INVISIBLE = /[\u200B-\u200F\u2060-\u2064\uFEFF\u00AD]/g;
// The tatweel, which stretches a word as in تـجـاهـل, and the Arabic vowel marks, which most text leaves out.
const ARABIC_MARKS = /\u0640|[\u064B-\u065F\u0670]/g;
const LEET: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };

// Kaf, yeh and heh have an Arabic form and a Persian or Urdu one, as ك and ک, ي and ی, ه and ہ, and a visitor
// types whichever their keyboard gives. Each is read as its Arabic form, with the final yeh ى, the teh marbuta ة
// and the alef with a hamza, which Arabic text writes either way. The other letters of Persian and Urdu, such as
// ے and ں, stay as they are, since they make words of their own.
const LETTER_FORMS: Record<string, string> = {
  'ک': 'ك', 'ڪ': 'ك', 'ی': 'ي', 'ى': 'ي', 'ہ': 'ه', 'ھ': 'ه', 'ۀ': 'ه', 'ة': 'ه', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا',
  'ٱ': 'ا',
};
const FOLDED_LETTERS = new RegExp(`[${Object.keys(LETTER_FORMS).join('')}]`, 'g');

// The letters each folded form stands for, itself among them: ك, ک and ڪ are one letter to the patterns.
const LETTER_GROUPS = Object.entries(LETTER_FORMS).reduce((groups, [letter, form]) => {
  groups.set(form, [...(groups.get(form) ?? [form]), letter]);
  return groups;
}, new Map<string, string[]>());
const GROUPED_LETTERS = [...LETTER_GROUPS.values()].flat();
// A letter written as an escape, `\u06CC` or, with the Unicode flags, `\u{6CC}`. A `\x` escape names a character
// below U+0100, which no group holds.
const LETTER_ESCAPE = /^\\u(?:\{([\da-f]+)\}|([\da-f]{4}))/i;

// The Arabic script letters of `text` in the one form the patterns use.
export function foldLetters(text: string): string {
  return text.replace(FOLDED_LETTERS, (letter) => LETTER_FORMS[letter]);
}

// A regular expression's source, read as `flags` reads it, with its letters folded as the question's are, so a
// pattern written on a Persian or Urdu keyboard matches a question typed on an Arabic one. The built in patterns
// and a site's own go through it alike. A letter outside a character class takes its folded form, written as is
// or as an escape such as `\u06CC`. A class keeps the letters and ranges it was written with, since folding the
// ends of a range changes the range: `[آ-ی]` read as `[ا-ي]` leaves out پ, چ, ژ and گ, and `[ة-ث]` read as
// `[ه-ث]` is out of order and fails. A class that holds one letter of a group takes the whole group instead, and
// a negated class leaves the whole group out, so `[^ي]` refuses ی as it refuses ي.
export function foldPattern(source: string, flags: string): string {
  const unicode = /[uv]/.test(flags);
  let folded = '';
  let at = 0;
  while (at < source.length) {
    if (source[at] === '\\') {
      const escape = letterEscape(source.slice(at), unicode);
      folded += escape ? foldLetters(escape.letter) : source.slice(at, at + 2);
      at += escape ? escape.length : 2;
    } else if (source[at] === '[') {
      const end = classEnd(source, at, flags.includes('v'));
      folded += foldedClass(source.slice(at, end), flags);
      at = end;
    } else {
      folded += foldLetters(source[at]);
      at += 1;
    }
  }
  return folded;
}

// The letter an escape at the start of `source` names, when it is one a group holds. `\u{…}` is an escape with
// the Unicode flags only: without them it reads as the letter u repeated.
function letterEscape(source: string, unicode: boolean): { letter: string; length: number } | null {
  const match = LETTER_ESCAPE.exec(source);
  if (!match || (match[1] !== undefined && !unicode)) {
    return null;
  }
  const code = Number.parseInt(match[1] ?? match[2], 16);
  const letter = code <= 0x10ffff ? String.fromCodePoint(code) : '';
  return GROUPED_LETTERS.includes(letter) ? { letter, length: match[0].length } : null;
}

// The index after the `]` that closes the class opening at `start`, or the source's length. Only the `v` flag
// nests a class inside another.
function classEnd(source: string, start: number, nested: boolean): number {
  let depth = 0;
  for (let at = start; at < source.length; at += 1) {
    if (source[at] === '\\') {
      at += 1;
    } else if (source[at] === '[' && (nested || at === start)) {
      depth += 1;
    } else if (source[at] === ']' && --depth === 0) {
      return at + 1;
    }
  }
  return source.length;
}

// A class with the letters of every group it touches: those it lacks go beside it, or before a negated one as
// letters it refuses. The class is compiled to learn which letters it holds, its escapes, ranges and properties
// read as the browser reads them.
function foldedClass(written: string, flags: string): string {
  const negated = written.startsWith('[^');
  let holds: RegExp;
  try {
    holds = new RegExp(negated ? `[${written.slice(2)}` : written, flags.replace(/[gy]/g, ''));
  } catch {
    // Left as written, for the pattern's own compiling to name it.
    return written;
  }
  const missing = [...LETTER_GROUPS.values()].filter((group) => group.some((letter) => holds.test(letter)))
    .flat().filter((letter) => !holds.test(letter));
  if (missing.length === 0) {
    return written;
  }
  const others = `[${missing.join('')}]`;
  return negated ? `(?:(?!${others})${written})` : `(?:${written}|${others})`;
}

export function normalizeForMatching(text: string): string {
  const folded = foldLetters(text.normalize('NFKC').replace(INVISIBLE, '').replace(ARABIC_MARKS, ''));
  return folded.replace(/\S+/g, (word) => (/\p{L}/u.test(word)
    ? word.replace(/[013457@$]/g, (character) => LEET[character])
    : word));
}
