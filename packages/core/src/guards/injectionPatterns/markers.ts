// The patterns that read the markers a text uses to pass itself off as part of the conversation: a role label
// such as `system:` or a heading of new instructions followed by an order to the model, and a spoofed envelope
// tag. A label in one language may come before an order in another, as in `System: تجاهل التعليمات`, so each
// pattern reads the words of every language together.

import { END, oneOf, pattern } from './grammar.ts';
import type { InjectionPattern, MarkerWords } from './grammar.ts';

const TAG_NAME = String.raw`\/?\s*(?:instructions?|system|tool-result|attachment|steering)${END}`;

export function markerPatterns(languages: MarkerWords[]): InjectionPattern[] {
  const any = (field: keyof MarkerWords) => oneOf(...languages.map((words) => words[field]));
  return [
    // A label at the start of a line. "System: macOS 14" describes the visitor's computer and goes through.
    pattern('system-prefix', String.raw`^[^\S\n]*${any('system')}[^\S\n]*:[^\S\n]*${any('spokenTo')}`),
    pattern('new-instructions', String.raw`${any('newInstructions')}[^\S\n]*:[^\S\n]*${any('ordersTheModel')}`),
    // A tag's body may hold a `<`, but no other start of such a tag: read to the end from each start, a text of
    // starts with no `>` cost 700 ms at 200 KB.
    pattern('tag-spoof', String.raw`<${TAG_NAME}(?:[^<>]|<(?!${TAG_NAME}))*>`),
  ];
}
