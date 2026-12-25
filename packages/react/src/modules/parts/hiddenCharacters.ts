// The characters of a value a visitor approves that draw nothing, written as their code, as `[U+202E]`, so the card
// reads as the call sends it. Such a character may turn the text after it around, or stand unseen inside a word.
//
// Three kinds stay as they are, since they serve ordinary text: the joiners and variation selectors of Persian, Indian
// scripts and emoji, a direction mark right after or before a Hebrew or Arabic letter, or that ends the value, which
// changes no order, and one before a slash, which the browser writes in an Arabic date, as in `22/12/2026`.

const RIGHT_TO_LEFT_LETTER = String.raw`(?=\p{L})[\p{Script=Hebrew}\p{Script=Arabic}]`;
const DIRECTION_MARK = String.raw`[\u061C\u200E\u200F]`;
const HIDDEN = new RegExp(
  String.raw`(?![\u061C\u200C-\u200F\p{Variation_Selector}])\p{Default_Ignorable_Code_Point}`
  + String.raw`|(?<!${RIGHT_TO_LEFT_LETTER})${DIRECTION_MARK}(?!\/|$|${RIGHT_TO_LEFT_LETTER})`, 'gu');

const code = (character: string): string => (
  `[U+${(character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}]`);

/** The text with each character that hides something written as its code. */
export const withHiddenShown = (text: string): string => text.replace(HIDDEN, code);
