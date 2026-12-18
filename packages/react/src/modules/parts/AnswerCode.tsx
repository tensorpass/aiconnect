// A code block of the answer: the code as the model wrote it, left to right and unwrapped, scrolling
// sideways inside the module when a line is wider than it, under a bar with the code's language and a
// button that copies the code. When the browser refuses the clipboard, the code is selected instead, so
// the visitor copies it from the selection.

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useModuleCopy } from '../../ModuleCopyContext.ts';
import { copyFallback } from '../../moduleMessages.ts';
import { CheckIcon, CopyIcon } from './icons.tsx';

// How long the button says the code was copied.
const COPIED_MS = 2000;

type Outcome = 'idle' | 'copied' | 'selected' | 'failed';

function selectCode(code: HTMLElement | null, text: string): Outcome {
  try {
    const selection = code?.ownerDocument.getSelection();
    if (code && selection && text && code.textContent === text) {
      selection.selectAllChildren(code);
      if (!selection.isCollapsed && selection.toString() === text) {
        return 'selected';
      }
    }
  } catch {
    // A browser can also refuse programmatic selection.
  }
  return 'failed';
}

function useCopyCode(text: string) {
  const codeRef = useRef<HTMLElement>(null);
  const latest = useRef(0);
  const [outcome, setOutcome] = useState<Outcome>('idle');
  useEffect(() => {
    if (outcome !== 'copied') {
      return undefined;
    }
    const timer = setTimeout(() => setOutcome('idle'), COPIED_MS);
    return () => clearTimeout(timer);
  }, [outcome]);
  const copy = async () => {
    // A late rejection must not replace a newer success or change the visitor's selection.
    const attempt = ++latest.current;
    setOutcome('idle');
    try {
      await navigator.clipboard.writeText(text);
      if (latest.current === attempt) {
        setOutcome('copied');
      }
    } catch {
      if (latest.current === attempt) {
        setOutcome(selectCode(codeRef.current, text));
      }
    }
  };
  return { codeRef, outcome, copy };
}

interface AnswerCodeProps {
  language: string;
  text: string;
  caret: ReactNode;
}

export function AnswerCode({ language, text, caret }: AnswerCodeProps) {
  const { locale, moduleMessages } = useModuleCopy();
  const { codeRef, outcome, copy } = useCopyCode(text);
  const copied = outcome === 'copied';
  const hint = outcome === 'selected' || outcome === 'failed' ? copyFallback[locale][outcome] : '';
  return (
    <div className="aic-code">
      <div className="aic-code-bar">
        {language ? <span className="aic-code-language" dir="ltr">{language}</span> : null}
        <button type="button" className="aic-code-copy" onClick={copy} data-copied={copied || undefined}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          <span>{copied ? moduleMessages.codeCopied : moduleMessages.copyCode}</span>
        </button>
      </div>
      <pre dir="ltr" tabIndex={0}><code ref={codeRef}>{text}</code>{caret}</pre>
      <span className={hint ? 'aic-code-hint' : 'aic-visually-hidden'} role="status">
        {copied ? moduleMessages.codeCopied : hint}
      </span>
    </div>
  );
}
