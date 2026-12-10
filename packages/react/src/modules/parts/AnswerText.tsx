// The answer as it streams: its light Markdown drawn as paragraphs, headings, lists, code blocks, dividers,
// tables and quotations, with the cyan caret at the end of the text while more is coming. Only the links the
// conversation's guards allow are drawn, and those to other sites open in a new tab. A safe answer that
// replaced what a guard stopped is marked, for the site's styles.

import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { answerBlocks, keepAllowedLinks } from './answerMarkdown.ts';
import type { AnswerBlock } from './answerMarkdown.ts';
import { AnswerCode } from './AnswerCode.tsx';
import { Runs } from './AnswerRuns.tsx';
import { AnswerTable } from './AnswerTable.tsx';

function Block({ block, caret }: { block: AnswerBlock; caret: ReactNode }) {
  if (block.kind === 'code') {
    return <AnswerCode language={block.language} text={block.text} caret={caret} />;
  }
  if (block.kind === 'rule') {
    return <><hr />{caret}</>;
  }
  if (block.kind === 'table') {
    const { align, header, rows, lastRowCells, dir } = block;
    return (
      <AnswerTable align={align} header={header} rows={rows} lastRowCells={lastRowCells} dir={dir} caret={caret} />
    );
  }
  if (block.kind === 'quote') {
    // The caret follows the last block of the quotation, where the answer is still being written.
    return (
      <blockquote dir={block.dir}>
        {block.blocks.map((inner, index) => (
          <Block key={index} block={inner} caret={index === block.blocks.length - 1 ? caret : null} />
        ))}
      </blockquote>
    );
  }
  if (block.kind === 'list') {
    // Each item takes the direction of its own words, and its number or bullet stands at its start: on the
    // left for an English item in a Hebrew module, on the right for a Hebrew item of the same list.
    const items = block.items.map((runs, index) => (
      <li key={index} dir="auto"><Runs runs={runs} caret={index === block.items.length - 1 ? caret : null} /></li>
    ));
    return block.ordered ? <ol start={block.start}>{items}</ol> : <ul>{items}</ul>;
  }
  const className = block.kind === 'heading' ? 'aic-answer-heading' : undefined;
  return <p className={className}><Runs runs={block.runs} caret={caret} /></p>;
}

export interface AnswerTextProps {
  text: string;
  streaming: boolean;
  linkAllowed: (href: string) => boolean;
  blocked?: boolean;
}

export function AnswerText({ text, streaming, linkAllowed, blocked }: AnswerTextProps) {
  const blocks = useMemo(
    () => keepAllowedLinks(answerBlocks(text, streaming), linkAllowed),
    [text, streaming, linkAllowed],
  );
  if (blocks.length === 0) {
    return null;
  }
  const caret = streaming ? <span className="aic-caret" aria-hidden="true" /> : null;
  return (
    <div className="aic-answer" data-blocked={blocked || undefined}>
      {blocks.map((block, index) => (
        <Block key={index} block={block} caret={index === blocks.length - 1 ? caret : null} />
      ))}
    </div>
  );
}
