// The direction of the answer's blocks. A text reads the direction HTML's `dir="auto"` reads: that of its first
// letter that has a direction of its own. A text that starts in Latin and holds right to left letters too, such as
// an Arabic sentence that opens with a product's name, is the exception (mixedDirection). A table and a quotation
// name it on their element, since `auto` skips every element that holds a `dir` of its own, such as a list item or a
// cell, and would read nothing from a block made only of those. A list takes the direction of the text above it, so
// its numbers or bullets stay in one column whatever its items' words are, and keep their side while it streams.

import type { InlineRun } from './answerInline.ts';
import type { AnswerBlock } from './answerMarkdown.ts';

export type Direction = 'rtl' | 'ltr';

const LETTER = /\p{L}/u;
const WORDS = /\p{L}[\p{L}\p{M}\p{N}'’-]*/gu;
const CAPITAL = /^\p{Lu}/u;
// The scripts written from right to left, the blocks Unicode gives a right to left direction by default: Hebrew,
// Arabic, Syriac, Thaana, N'Ko and their presentation forms, and above U+FFFF the historic and living scripts of
// U+10800 to U+10FFF, such as Hanifi Rohingya and Yezidi, and of U+1E800 to U+1EFFF, such as Adlam and Mende
// Kikakui, which only a pattern with the `u` flag reads as one letter.
export const RIGHT_TO_LEFT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;

/** `rtl` or `ltr` from the first letter of the text, or undefined for a text with no letter, such as numbers. */
export function firstStrongDirection(text: string): Direction | undefined {
  const letter = LETTER.exec(text)?.[0];
  if (letter === undefined) {
    return undefined;
  }
  return RIGHT_TO_LEFT.test(letter) ? 'rtl' : 'ltr';
}

/** The text of inline runs, as the reader sees it. */
export function runsText(runs: InlineRun[]): string {
  return runs.map((run) => (run.kind === 'text' || run.kind === 'code' ? run.text : runsText(run.runs))).join('');
}

// The words of the text that tell its language: its code and its links labelled with their address are in Latin letters
// in every language. It has the line breaks of `runsText`.
function proseText(runs: InlineRun[]): string {
  return runs.map((run) => {
    if (run.kind === 'text') {
      return run.text;
    }
    const skipped = run.kind === 'code' || (run.kind === 'link' && run.address);
    return skipped ? runsText([run]).replace(/[^\n]+/g, ' ') : proseText(run.runs);
  }).join('');
}

/**
 * The direction of a line whose first letter reads left to right and that holds right to left words too, or undefined
 * for any other line, which reads the direction of its first letter. An Arabic or Hebrew sentence holds Latin names,
 * which start with a capital, where an English sentence that quotes an Arabic word is made of words in small letters.
 * So the right to left words are counted against the Latin words that start with no capital. An English title gives
 * every word a capital, so its words look like names: with as many capitalised words as right to left ones, or more,
 * the line takes the direction of the text above it (`above`), and so it does with as many small words. With no text
 * above, it reads right to left when the capitalised words are as many, and left to right in the other two cases.
 * A number in Arabic digits is no word, so it turns nothing. `above` is asked only when the words do not decide.
 */
function mixedLineDirection(line: string, prose: string, above: () => Direction | undefined): Direction | undefined {
  if (firstStrongDirection(line) !== 'ltr') {
    return undefined;
  }
  let rightToLeft = 0;
  let small = 0;
  let capitalised = 0;
  for (const [word] of prose.matchAll(WORDS)) {
    if (firstStrongDirection(word) === 'rtl') {
      rightToLeft += 1;
    } else if (CAPITAL.test(word)) {
      capitalised += 1;
    } else {
      small += 1;
    }
  }
  if (rightToLeft === 0) {
    return undefined;
  }
  if (small > rightToLeft) {
    return 'ltr';
  }
  if (rightToLeft === small || rightToLeft < capitalised) {
    return above() ?? 'ltr';
  }
  return rightToLeft === capitalised ? above() ?? 'rtl' : 'rtl';
}

/**
 * The direction of a text with a line that mixes both directions (mixedLineDirection), or undefined for any other
 * text. The styles give each line of a paragraph the direction of its own first letter, and one direction on the
 * paragraph would turn them all, so a text whose lines do not all read the same way names none.
 */
export function mixedDirection(runs: InlineRun[], above?: Direction): Direction | undefined {
  return mixedRunsDirection(runs, () => above);
}

/**
 * questionDirection names the direction of a question the visitor typed that mixes both directions, as mixedDirection
 * does for a paragraph: a Persian, Arabic or Hebrew question that opens with a Latin name, as in "AI Connect چیه؟",
 * reads right to left. Any other question gets `auto`, and each of its lines takes the direction of its first letter
 * (answer.css).
 */
export function questionDirection(text: string): Direction | 'auto' {
  return mixedDirection([{ kind: 'text', text }]) ?? 'auto';
}

function mixedRunsDirection(runs: InlineRun[], above: () => Direction | undefined): Direction | undefined {
  const prose = proseText(runs).split('\n');
  let mixed = false;
  let shared: Direction | undefined;
  for (const [index, line] of runsText(runs).split('\n').entries()) {
    const named = mixedLineDirection(line, prose[index], () => shared ?? above());
    const dir = named ?? firstStrongDirection(line);
    if (dir && shared && dir !== shared) {
      return undefined;
    }
    mixed ||= named !== undefined;
    shared ??= dir;
  }
  return mixed ? shared : undefined;
}

function blockText(block: AnswerBlock): string {
  switch (block.kind) {
    case 'paragraph':
    case 'heading':
      return runsText(block.runs);
    case 'list':
      return block.items.map(({ runs, blocks }) => [runsText(runs), ...(blocks ?? []).map(blockText)].join(' '))
        .join(' ');
    case 'table':
      return [block.header, ...block.rows].flat().map(runsText).join(' ');
    case 'quote':
      return block.blocks.map(blockText).join(' ');
    default:
      return '';
  }
}

/** The block with the direction of its first letter, named on the block where it has one. */
export function withDirection<Block extends Extract<AnswerBlock, { kind: 'table' | 'quote' }>>(block: Block): Block {
  const dir = firstStrongDirection(blockText(block));
  return dir ? { ...block, dir } : block;
}

type TextBlock = Extract<AnswerBlock, { kind: 'paragraph' | 'heading' }>;

const isText = (block: AnswerBlock): block is TextBlock => block.kind === 'paragraph' || block.kind === 'heading';

// The direction of a block whose own is named already, where it mixes both (nameMixedDirection).
function blockDirection(block: AnswerBlock): Direction | undefined {
  if (block.kind === 'list') {
    return block.dir;
  }
  return (isText(block) ? block.dir : undefined) ?? firstStrongDirection(blockText(block));
}

// The direction of the nearest block above `end` with a letter.
function directionAbove(blocks: AnswerBlock[], end: number): Direction | undefined {
  for (let at = end - 1; at >= 0; at -= 1) {
    const dir = blockDirection(blocks[at]);
    if (dir) {
      return dir;
    }
  }
  return undefined;
}

// The direction of the block at `at` when it is a paragraph or a heading that mixes both. The blocks above it are
// named already, so they are never worked out again, and they are read only when its own words do not decide.
function mixedBlockDirection(blocks: AnswerBlock[], at: number): Direction | undefined {
  const block = blocks[at];
  return block && isText(block) && RIGHT_TO_LEFT.test(proseText(block.runs))
    ? mixedRunsDirection(block.runs, () => directionAbove(blocks, at)) : undefined;
}

/**
 * Names the direction of the block at `at` when it is a paragraph or a heading that mixes both directions, once every
 * line it holds is read. The styles give any other one the direction of its first letter.
 */
export function nameMixedDirection(blocks: AnswerBlock[], at: number): void {
  const dir = mixedBlockDirection(blocks, at);
  if (dir) {
    (blocks[at] as TextBlock).dir = dir;
  }
}

/**
 * The direction a list opening after `blocks` takes: that of the nearest block above it with a letter, which is
 * the language the answer writes in there, so a Hebrew answer's list of Latin titles keeps its numbers on the
 * right and an English answer in a Hebrew module keeps them on the left. A list written under an item with no
 * such block above it in the item takes the direction of the list around it (`around`). A list with no letter
 * above it takes the direction of its own first letter (`firstItem`, then each item it adds while it has none).
 * Every line above the list has arrived by the time it opens, so its direction never changes as its items stream.
 */
export function listDirection(
  blocks: AnswerBlock[], firstItem: InlineRun[], around?: Direction,
): Direction | undefined {
  // The block right above is named only once this list has opened.
  return mixedBlockDirection(blocks, blocks.length - 1) ?? directionAbove(blocks, blocks.length) ?? around
    ?? mixedDirection(firstItem) ?? firstStrongDirection(runsText(firstItem));
}
