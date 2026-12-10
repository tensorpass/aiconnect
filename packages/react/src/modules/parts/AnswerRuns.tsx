// The inline runs of an answer as elements: bold, italic, code and links, shared by the blocks that hold text
// (paragraphs, lists, table cells), with the caret that follows the last run while the answer streams.

import type { ReactNode } from 'react';
import { onSite } from './answerMarkdown.ts';
import type { InlineRun } from './answerMarkdown.ts';

function Run({ run }: { run: InlineRun }) {
  switch (run.kind) {
    case 'strong':
      return <strong><Runs runs={run.runs} caret={null} /></strong>;
    case 'em':
      return <em><Runs runs={run.runs} caret={null} /></em>;
    case 'code':
      return <code>{run.text}</code>;
    case 'link': {
      const external = !onSite(run.href);
      return (
        <a href={run.href} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined}>
          <Runs runs={run.runs} caret={null} />
        </a>
      );
    }
    default:
      return <>{run.text}</>;
  }
}

export function Runs({ runs, caret }: { runs: InlineRun[]; caret: ReactNode }) {
  return <>{runs.map((run, index) => <Run key={index} run={run} />)}{caret}</>;
}
