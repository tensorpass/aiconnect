// The Copy action under a finished answer: it copies the answer as the model wrote it, in Markdown, so
// headings, lists and tables survive a paste into a document or a message. It is built the same way as
// the Copy code button of a code block (AnswerCode.tsx): the button says Copied for about two seconds, a
// status region announces it, and when the browser refuses the clipboard the answer is selected instead,
// so the visitor copies it from the selection. The copy stays on the visitor's device: nothing is sent
// anywhere, and no account of the site's is involved.

import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { useModuleCopy } from '../../ModuleCopyContext.ts';
import { CheckIcon, CopyIcon } from './icons.tsx';

// How long the button says the answer was copied.
const COPIED_MS = 2000;

// Writes the text to the clipboard, and selects what it came from when the browser refuses, as it does
// outside a secure context or without the visitor's permission. Says whether the clipboard took it.
export async function copyTextOrSelect(
  text: string,
  writeText: (text: string) => Promise<void>,
  select: () => void,
): Promise<boolean> {
  try {
    await writeText(text);
    return true;
  } catch {
    select();
    return false;
  }
}

function selectAnswer(answer: HTMLElement | null) {
  const selection = answer?.ownerDocument.getSelection();
  if (answer && selection) {
    selection.selectAllChildren(answer);
  }
}

interface CopyAnswerProps {
  // The answer as the model wrote it, in Markdown.
  text: string;
  // The drawn answer, selected when the clipboard is refused.
  answerRef: RefObject<HTMLDivElement | null>;
}

export function CopyAnswer({ text, answerRef }: CopyAnswerProps) {
  const { moduleMessages } = useModuleCopy();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) {
      return undefined;
    }
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    const done = await copyTextOrSelect(
      text,
      (value) => navigator.clipboard.writeText(value),
      () => selectAnswer(answerRef.current),
    );
    if (done) {
      setCopied(true);
    }
  };
  return (
    <span className="aic-copy-answer-row">
      <button type="button" className="aic-copy-answer" onClick={copy} data-copied={copied || undefined}>
        {copied ? <CheckIcon /> : <CopyIcon />}
        <span>{copied ? moduleMessages.codeCopied : moduleMessages.copyAnswer}</span>
      </button>
      <span className="aic-visually-hidden" role="status">{copied ? moduleMessages.codeCopied : ''}</span>
    </span>
  );
}
