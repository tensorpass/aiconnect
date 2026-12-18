// Which underscores of a line mark bold or italic words, by CommonMark's rules for `_`: a run of underscores opens
// before a word and closes after one, and a run inside a word, as in `snake_case`, does neither. One underscore on
// each side is italic, two are bold and three are both. The line is read once, when its first underscore is met, and
// each run that opens finds the next run of its length that closes by moving forward only, so a line of underscores
// that close nothing costs no more than a line of text. A run longer than three stays text, as in a blank to fill in.

const UNDERSCORE = 0x5f;
const LONGEST_RUN = 3;
const SPACE = /\s/;
const PUNCTUATION = /[\p{P}\p{S}]/u;

/** The runs of underscores of a line that may mark words. */
export interface Underscores {
  // The length of each run that opens, by its start.
  opening: Map<number, number>;
  // The starts of the runs that close, in order, at the index of their length.
  closing: number[][];
  // How many closing runs of each length the line has been read past.
  passed: number[];
}

/** Bold or italic words between two runs of `length` underscores, the second one at `close`. */
export interface UnderscoredWords {
  length: number;
  close: number;
}

// The character that ends at `at`, or an empty text at the start of the line.
function characterBefore(text: string, at: number): string {
  const pair = at > 1 ? text.codePointAt(at - 2) ?? 0 : 0;
  return pair > 0xffff ? String.fromCodePoint(pair) : text.slice(Math.max(at - 1, 0), at);
}

// The character that starts at `at`, or an empty text at the end of the line.
function characterAt(text: string, at: number): string {
  return at < text.length ? String.fromCodePoint(text.codePointAt(at) ?? 0) : '';
}

// Whether a run between `before` and `after` opens and closes: CommonMark's left and right flanking runs, with the
// rule that keeps an underscore inside a word as text. The two ends of the line count as spaces.
function flanks(before: string, after: string): { opens: boolean; closes: boolean } {
  const [spaceBefore, spaceAfter] = [before, after].map((char) => char === '' || SPACE.test(char));
  const [markBefore, markAfter] = [before, after].map((char) => PUNCTUATION.test(char));
  const left = !spaceAfter && (!markAfter || spaceBefore || markBefore);
  const right = !spaceBefore && (!markBefore || spaceAfter || markAfter);
  return { opens: left && (!right || markBefore), closes: right && (!left || markAfter) };
}

/**
 * Reads the runs of underscores of `text`. `markEnd` gives the end of the code span, link, address or escape that
 * starts at an index, or -1, since an underscore inside one of them marks nothing.
 */
export function readUnderscores(text: string, markEnd: (at: number) => number): Underscores {
  const found: Underscores = { opening: new Map(), closing: [[], [], [], []], passed: [0, 0, 0, 0] };
  let at = 0;
  while (at < text.length) {
    if (text.charCodeAt(at) !== UNDERSCORE) {
      at = Math.max(markEnd(at), at + 1);
      continue;
    }
    let end = at;
    while (text.charCodeAt(end) === UNDERSCORE) {
      end += 1;
    }
    const length = end - at;
    if (length <= LONGEST_RUN) {
      const { opens, closes } = flanks(characterBefore(text, at), characterAt(text, end));
      if (opens) {
        found.opening.set(at, length);
      }
      if (closes) {
        found.closing[length].push(at);
      }
    }
    at = end;
  }
  return found;
}

/** The words the run at `at` opens, or null. A line asks with growing positions. */
export function underscoredWords(found: Underscores, at: number): UnderscoredWords | null {
  const length = found.opening.get(at);
  if (length === undefined) {
    return null;
  }
  const closing = found.closing[length];
  while (closing[found.passed[length]] <= at) {
    found.passed[length] += 1;
  }
  const close = closing[found.passed[length]];
  return close === undefined ? null : { length, close };
}
