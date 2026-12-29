// The finished answer as the lines a screen reader says: its words without their Markdown marks, one line for each
// paragraph, heading, list item and table row. An ordered item keeps its number, which the answer may refer to.

import type { AnswerBlock } from './answerMarkdown.ts';
import { answerBlocks } from './answerMarkdown.ts';
import { runsText } from './textDirection.ts';

type ListBlock = Extract<AnswerBlock, { kind: 'list' }>;

function listLines({ ordered, start = 1, items }: ListBlock): string[] {
  return items.flatMap(({ runs, blocks = [] }, index) => [
    `${ordered ? `${start + index}. ` : ''}${runsText(runs)}`, ...blocks.flatMap(blockLines),
  ]);
}

function blockLines(block: AnswerBlock): string[] {
  switch (block.kind) {
    case 'rule':
      return [];
    case 'code':
      return [block.text];
    case 'list':
      return listLines(block);
    case 'quote':
      return block.blocks.flatMap(blockLines);
    case 'table':
      return [block.header, ...block.rows].map((cells) => cells.map(runsText).join(', '));
    default:
      return [runsText(block.runs)];
  }
}

export function spokenAnswer(text: string): string[] {
  return answerBlocks(text).flatMap(blockLines).filter((line) => line.trim());
}
