// A table of the answer: a header and the rows received so far, in a frame that scrolls sideways when the
// columns are wider than the module, as a code block does, so a narrow popup or a phone keeps every word whole.
// While the answer streams, the caret goes inside the cell being written, the last one the last row holds, which
// keeps the table valid: `| Du` shows `Du` and the caret in the first column. A cell reads its own direction through
// `dir="auto"` on its text, so a Latin title inside a Hebrew column does not move its column; the table itself
// names the direction of its first letter, which a cell's own `dir` would otherwise hide from `auto`.

import type { ReactNode } from 'react';
import type { InlineRun } from './answerMarkdown.ts';
import { Runs } from './AnswerRuns.tsx';
import type { TableAlign } from './tableMarkdown.ts';

export interface AnswerTableProps {
  align: TableAlign[];
  header: InlineRun[][];
  rows: InlineRun[][][];
  lastRowCells: number;
  dir?: 'rtl' | 'ltr';
  caret: ReactNode;
}

function Cell({ runs, caret }: { runs: InlineRun[]; caret: ReactNode }) {
  return <span className="aic-cell-text" dir="auto"><Runs runs={runs} caret={caret} /></span>;
}

export function AnswerTable({ align, header, rows, lastRowCells, dir, caret }: AnswerTableProps) {
  const lastColumn = header.length - 1;
  const lastRow = rows.length - 1;
  const writtenColumn = Math.min(Math.max(lastRowCells, 1), header.length) - 1;
  return (
    <div className="aic-table" tabIndex={0}>
      <table dir={dir}>
        <thead>
          <tr>
            {header.map((runs, column) => (
              <th key={column} scope="col" data-align={align[column] ?? undefined}>
                <Cell runs={runs} caret={lastRow < 0 && column === lastColumn ? caret : null} />
              </th>
            ))}
          </tr>
        </thead>
        {rows.length > 0 ? (
          <tbody>
            {rows.map((row, line) => (
              <tr key={line}>
                {row.map((runs, column) => (
                  <td key={column} data-align={align[column] ?? undefined}>
                    <Cell runs={runs} caret={line === lastRow && column === writtenColumn ? caret : null} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ) : null}
      </table>
    </div>
  );
}
