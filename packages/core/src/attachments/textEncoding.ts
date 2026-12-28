// The text of a file whose encoding nobody names. A browser does not say how a picked file is written, and the plain
// CSV that Excel saves on Windows, like the ANSI text of Notepad, is in the code page of the computer: Windows-1252
// in Western Europe and the Americas, Windows-1251 in Russia or Kazakhstan, GBK in China. The bytes are read as UTF-8
// first, then in the code page of a language the visitor reads, then as Windows-1252.

// The code pages of the languages with a script of their own, from the table the HTML Standard gives for a text that
// names no encoding (https://html.spec.whatwg.org/multipage/parsing.html#determining-the-character-encoding). Greek
// has Windows-1253 here, which Windows writes, in place of ISO-8859-7. A language of the table in Latin letters, such
// as Polish, is left out: nothing in the text tells its code page from Windows-1252.
const CODE_PAGES: [encoding: string, languages: string[]][] = [
  ['windows-1251', ['be', 'bg', 'kk', 'ky', 'mk', 'ru', 'sah', 'sr', 'tg', 'tt', 'uk']],
  ['windows-1253', ['el']],
  ['windows-1255', ['he']],
  ['windows-1256', ['ar', 'fa']],
  ['windows-874', ['th']],
  ['shift_jis', ['ja']],
  ['euc-kr', ['ko']],
  ['gbk', ['zh']],
];
const TRADITIONAL_CHINESE = /^zh-(?:hant|hk|mo|tw)\b/i;

function codePageOf(language: string): string | undefined {
  if (TRADITIONAL_CHINESE.test(language)) {
    return 'big5';
  }
  const [base] = language.toLowerCase().split('-');
  return CODE_PAGES.find(([, languages]) => languages.includes(base))?.[0];
}

function decoded(bytes: ArrayBuffer, encoding: string): string | null {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;

// Whether the letters past ASCII make words of their own, as in "чай", more often than they touch an ASCII letter. In
// the wrong code page, the accents of a French text give words such as "Crиme" instead.
function hasOwnWords(text: string): boolean {
  const own = count(text, /(?<![a-z])[^\P{L}a-z]{2,}(?![a-z])/giu);
  return own > count(text, /[a-z][^\P{L}a-z]|[^\P{L}a-z][a-z]/giu);
}

// Whether the bytes are a UTF-8 text with a damaged part, which keeps most of its letters past ASCII. A text in a code
// page loses most of them, but not all: "Ч" and "ё", side by side in Windows-1251, are the two bytes of a UTF-8 letter.
function isDamagedUtf8(text: string): boolean {
  return count(text, /[^\p{ASCII}\uFFFD]/gu) >= count(text, /\uFFFD/g);
}

// The text of the bytes, for a visitor who reads `languages`, the first one first.
export function decodeText(bytes: ArrayBuffer, languages: readonly string[]): string {
  const text = new TextDecoder().decode(bytes);
  if (!text.includes('\uFFFD') || isDamagedUtf8(text) || decoded(bytes, 'utf-8') !== null) {
    return text;
  }
  for (const language of languages) {
    const encoding = codePageOf(language);
    const read = encoding ? decoded(bytes, encoding) : null;
    if (read && hasOwnWords(read)) {
      return read;
    }
  }
  return new TextDecoder('windows-1252').decode(bytes);
}
