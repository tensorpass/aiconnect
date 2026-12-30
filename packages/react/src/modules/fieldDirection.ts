// The direction of a field the visitor types into, the question box and the search bar. Text with a letter takes
// the direction of its own words, so an English question in a Hebrew or Arabic module keeps its question mark at
// its end, and a Persian, Arabic or Hebrew question that opens with a Latin name reads right to left as it is
// typed, matching its bubble once sent (`questionDirection`). Until a letter appears the field keeps the module's
// direction: an empty field shows its placeholder in the module's language, and digits or punctuation alone stay
// where the module writes.

import { questionDirection } from './parts/textDirection.ts';
import type { Direction } from './parts/textDirection.ts';

export type FieldDirection = Direction | 'auto' | undefined;

const LETTER = /\p{L}/u;

/**
 * The direction of `text` once it holds a letter (`'rtl'` or `'ltr'` for a mixed line, `'auto'` otherwise), and
 * `undefined` (the module's direction) before.
 */
export function fieldDirection(text: string): FieldDirection {
  return LETTER.test(text) ? questionDirection(text) : undefined;
}
