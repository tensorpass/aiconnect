// The direction of a text as HTML's `dir="auto"` reads it: that of its first letter that has a direction of its
// own. A table and a quotation name it on their element, since `auto` skips every element that holds a `dir` of
// its own, such as a list item or a cell, and would read nothing from a block made only of those.

const LETTER = /\p{L}/u;
// The scripts written from right to left: Hebrew, Arabic, Syriac, Thaana, N'Ko and their presentation forms.
const RIGHT_TO_LEFT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

/** `rtl` or `ltr` from the first letter of the text, or undefined for a text with no letter, such as numbers. */
export function firstStrongDirection(text: string): 'rtl' | 'ltr' | undefined {
  const letter = LETTER.exec(text)?.[0];
  if (letter === undefined) {
    return undefined;
  }
  return RIGHT_TO_LEFT.test(letter) ? 'rtl' : 'ltr';
}
