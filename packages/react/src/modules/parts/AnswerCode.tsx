// A code block of the answer: the code as the model wrote it, left to right and unwrapped, scrolling
// sideways inside the module when a line is wider than it, under a bar with the code's language and a
// button that copies the code. When the browser refuses the clipboard, the code is selected instead, so
// the visitor copies it from the selection, and the bar says so in place of a silent selection.

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useModuleCopy } from '../../ModuleCopyContext.ts';
import { CheckIcon, CopyIcon } from './icons.tsx';

// How long the button says the code was copied.
const COPIED_MS = 2000;

// What the latest press of the button did: copied the code, selected it for the visitor to copy, or neither.
type CopyState = 'idle' | 'copied' | 'selected' | 'failed';

// Selects the whole code and says whether the selection holds it.
function selectCode(code: HTMLElement | null): boolean {
  try {
    const selection = code?.ownerDocument.getSelection();
    if (!code || !selection) {
      return false;
    }
    selection.selectAllChildren(code);
    return selection.toString() === code.textContent;
  } catch {
    // A browser may refuse a selection made by script as well.
    return false;
  }
}

function useCopyCode(text: string) {
  const codeRef = useRef<HTMLElement>(null);
  const latest = useRef(0);
  const [state, setState] = useState<CopyState>('idle');
  useEffect(() => {
    if (state !== 'copied') {
      return undefined;
    }
    const timer = setTimeout(() => setState('idle'), COPIED_MS);
    return () => clearTimeout(timer);
  }, [state]);
  const copy = async () => {
    // Only the latest press speaks: an earlier write that settles late changes neither the words nor the selection.
    const attempt = ++latest.current;
    try {
      await navigator.clipboard.writeText(text);
      if (latest.current === attempt) {
        setState('copied');
      }
    } catch {
      // A refused write replaces an earlier "Copied" at once, so the visitor never pastes the clipboard it left.
      if (latest.current === attempt) {
        setState(selectCode(codeRef.current) ? 'selected' : 'failed');
      }
    }
  };
  return { codeRef, state, copy };
}

interface AnswerCodeProps {
  language: string;
  text: string;
  caret: ReactNode;
}

export function AnswerCode({ language, text, caret }: AnswerCodeProps) {
  const { moduleMessages } = useModuleCopy();
  const { codeRef, state, copy } = useCopyCode(text);
  const copied = state === 'copied';
  const status = { idle: '', copied: moduleMessages.codeCopied, selected: moduleMessages.codeSelected,
    failed: moduleMessages.codeNotCopied }[state];
  return (
    <div className="aic-code">
      <div className="aic-code-bar">
        {language ? <span className="aic-code-language" dir="ltr">{language}</span> : null}
        {/* The button shows "Copied" itself, so only a refused copy shows its words in the bar. */}
        <span className={copied || !status ? 'aic-visually-hidden' : 'aic-code-note'} role="status">{status}</span>
        <button type="button" className="aic-code-copy" onClick={copy} data-copied={copied || undefined}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          <span>{copied ? moduleMessages.codeCopied : moduleMessages.copyCode}</span>
        </button>
      </div>
      <pre dir="ltr" tabIndex={0}><code ref={codeRef}>{text}</code>{caret}</pre>
    </div>
  );
}
