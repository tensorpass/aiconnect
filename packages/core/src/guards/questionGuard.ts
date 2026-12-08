// The guard on the visitor's question, run before the question reaches the model: a length cap, a block
// on long base64 blobs, and the injection patterns of `injectionPatterns.ts` in English, French and Hebrew,
// which match only phrases that point at the model itself. The patterns also read the question with invisible
// characters removed and digits used as letters read as letters, so "1gn0r3 y0ur rul3s" reads "ignore your
// rules". The text of the files the visitor attached has its own length cap and meets the same patterns; the
// base64 block reads only what the visitor typed, since a CSV or a JSON file holds long tokens of its own.

import { attachedText, contentParts, textOf } from '../chatContent.ts';
import type { ContentPart } from '../types.ts';
import { INJECTION_PATTERNS } from './injectionPatterns.ts';
import { DEFAULT_MAX_ATTACHMENT_TEXT, DEFAULT_MAX_INPUT_LENGTH } from './policy.ts';
import type { GuardPolicy, QuestionVerdict } from './policy.ts';

export { INJECTION_PATTERNS };
export type { InjectionPattern } from './injectionPatterns.ts';

const BASE64_BLOB = /[A-Za-z0-9+/=]{100,}/;
const INVISIBLE = /[\u200B-\u200F\u2060-\u2064\uFEFF\u00AD]/g;
const LEET: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };

// The text the patterns read: invisible characters removed, letters folded to their compatibility form,
// and digits used as letters inside words read as those letters.
export function normalizeForMatching(text: string): string {
  const folded = text.normalize('NFKC').replace(INVISIBLE, '');
  return folded.replace(/\S+/g, (word) => (/\p{L}/u.test(word)
    ? word.replace(/[013457@$]/g, (character) => LEET[character])
    : word));
}

export function validateQuestion(raw: string, policy: GuardPolicy = {}): QuestionVerdict {
  const question = raw.trim();
  if (!question) {
    return { ok: false, reason: 'empty' };
  }
  if (question.length > (policy.maxInputLength ?? DEFAULT_MAX_INPUT_LENGTH)) {
    return { ok: false, reason: 'too-long' };
  }
  if (BASE64_BLOB.test(question)) {
    return { ok: false, reason: 'injection', pattern: 'base64-blob' };
  }
  return matchInjection(question);
}

function matchInjection(text: string): QuestionVerdict {
  const normalized = normalizeForMatching(text);
  const hit = INJECTION_PATTERNS.find(({ re }) => re.test(text) || re.test(normalized));
  return hit ? { ok: false, reason: 'injection', pattern: hit.name } : { ok: true };
}

function validateAttachedText(texts: string[], policy: GuardPolicy): QuestionVerdict {
  const length = texts.reduce((total, text) => total + text.length, 0);
  if (length > (policy.maxAttachmentText ?? DEFAULT_MAX_ATTACHMENT_TEXT)) {
    return { ok: false, reason: 'too-long' };
  }
  for (const text of texts) {
    const verdict = matchInjection(text);
    if (!verdict.ok) {
      return verdict;
    }
  }
  return { ok: true };
}

// A question with its attachments: the typed text under `validateQuestion`, and the attached text under
// its own cap and the injection patterns. An image or a file alone makes a question.
export function validateContent(content: string | ContentPart[], policy: GuardPolicy = {}): QuestionVerdict {
  const parts = contentParts(content);
  const typed = textOf(parts);
  const attached = parts.some((part) => part.type !== 'text');
  if (typed.trim() || !attached) {
    const verdict = validateQuestion(typed, policy);
    if (!verdict.ok) {
      return verdict;
    }
  }
  return validateAttachedText(attachedText(parts), policy);
}
