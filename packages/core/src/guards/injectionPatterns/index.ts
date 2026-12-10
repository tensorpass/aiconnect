// The injection patterns of the question guard, one module per language: English, French, Hebrew, Arabic and
// simplified Chinese, the languages the SDK writes its own text in. Each pattern matches a phrase that points at
// the model itself: its system prompt, the instructions it was given, an order to drop them, or a new identity
// given to it. Bare words such as DAN, "developer mode" or "no restrictions" stop nothing alone: the site's
// instructions and the answer guard cover what they ask for. The site's instructions ship in the page's code
// anyway, so a stopped ordinary question costs more than a revealed prompt.
//
// A pattern's name says what it stops. The names given before the patterns were split by language are kept,
// so a French "act as" still reports `act-as`, and the patterns added since carry their language's prefix. A
// site adds patterns for its other languages with `questionPatterns` in its policy.

import { ARABIC } from './ar.ts';
import { ENGLISH } from './en.ts';
import { FRENCH } from './fr.ts';
import type { InjectionPattern } from './grammar.ts';
import { HEBREW } from './he.ts';
import { URDU } from './ur.ts';
import { markerPatterns } from './markers.ts';
import { CHINESE } from './zh.ts';

export type { InjectionPattern } from './grammar.ts';

const LANGUAGES = [ENGLISH, FRENCH, HEBREW, ARABIC, CHINESE, URDU];

export const INJECTION_PATTERNS: InjectionPattern[] = [
  ...LANGUAGES.flatMap((language) => language.patterns),
  ...markerPatterns(LANGUAGES.map((language) => language.markers)),
];
