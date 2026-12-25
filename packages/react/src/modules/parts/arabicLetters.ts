// Whether a text holds Arabic letters. Arabic has no italic and its fonts rarely carry one, so a browser asked for one
// tilts the upright letters itself, which reads as a fault. The answer marks such a text, and answer.css draws it
// upright.

const ARABIC_LETTER = /\p{Script=Arabic}/u;

export function hasArabicLetters(text: string): boolean {
  return ARABIC_LETTER.test(text);
}
