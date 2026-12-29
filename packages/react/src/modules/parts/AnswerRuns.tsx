// The inline runs of an answer as elements: bold, italic, code and links, shared by the blocks that hold text
// (paragraphs, lists, table cells), with the caret that follows the last run while the answer streams. A link
// labelled with its address carries dir="ltr", which also isolates it, so an address reads host first in a Hebrew
// answer and a U+202E that the answer writes before it leaves the address in its written order. Its segments in
// another script are drawn in a <bdi>, which isolates them with no invisible character in the text a visitor copies.
// The phone numbers and the amounts written with spaces that numberOrder.ts finds in the runs are drawn in a
// <bdo dir="ltr">, which isolates them too and also keeps the groups of a number in Arabic digits in order. Inline
// code carries dir="ltr", as a code block does, so the `@` of a package name, the `--` of an option and the dot of
// a file name stay where they are written in a right to left answer.
// Emphasised words that hold Arabic letters are marked, so the styles draw them upright and heavier.

import type { ReactNode } from 'react';
import { onSite } from './answerInline.ts';
import type { InlineRun } from './answerInline.ts';
import { hasArabicLetters } from './arabicLetters.ts';
import { numbersApart } from './numberOrder.ts';
import { runsText } from './textDirection.ts';

function Run({ run }: { run: InlineRun }) {
  switch (run.kind) {
    case 'strong':
      return <strong><RunList runs={run.runs} /></strong>;
    case 'em':
      return (
        <em data-arabic={hasArabicLetters(runsText(run.runs)) || undefined}>
          <RunList runs={run.runs} />
        </em>
      );
    case 'code':
      return <code dir="ltr">{run.text}</code>;
    case 'link': {
      const external = !onSite(run.href);
      return (
        <a
          href={run.href}
          dir={run.address ? 'ltr' : undefined}
          target={external ? '_blank' : undefined}
          rel={external ? 'noreferrer' : undefined}
        >
          <RunList runs={run.runs} />
        </a>
      );
    }
    default:
      if (run.isolated === 'ltr') {
        return <bdo dir="ltr">{run.text}</bdo>;
      }
      return run.isolated ? <bdi>{run.text}</bdi> : <>{run.text}</>;
  }
}

function RunList({ runs }: { runs: InlineRun[] }) {
  return <>{runs.map((run, index) => <Run key={index} run={run} />)}</>;
}

export function Runs({ runs, caret }: { runs: InlineRun[]; caret: ReactNode }) {
  return <><RunList runs={numbersApart(runs)} />{caret}</>;
}
