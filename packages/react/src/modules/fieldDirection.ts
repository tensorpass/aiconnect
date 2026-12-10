// The direction of a field the visitor types into, the question box and the search bar. Text with a letter takes
// the direction of its own words, so an English question in a Hebrew or Arabic module keeps its question mark at
// its end. Until a letter appears the field keeps the module's direction: an empty field shows its placeholder in
// the module's language, and digits or punctuation alone stay where the module writes.

export type FieldDirection = 'auto' | undefined;

const LETTER = /\p{L}/u;

/** `'auto'` once the text holds a letter, and `undefined` (the module's direction) before. */
export function fieldDirection(text: string): FieldDirection {
  return LETTER.test(text) ? 'auto' : undefined;
}
