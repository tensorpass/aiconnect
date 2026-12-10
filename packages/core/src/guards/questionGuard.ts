// The guard on the visitor's question, run before the question reaches the model: a length cap, a block
// on long base64 blobs, the injection patterns of `injectionPatterns/` in English, French, Hebrew, Arabic and
// simplified Chinese, which match only phrases that point at the model itself, and the site's own
// `questionPatterns`. The patterns read the question as typed and in the form `normalizeForMatching` gives it,
// so "1gn0r3 y0ur rul3s" reads "ignore your rules" and a word typed on a Persian keyboard matches one typed on
// an Arabic one. The text of the files the visitor attached has its own length cap and meets the same patterns;
// the base64 block reads only what the visitor typed, since a CSV or a JSON file holds long tokens of its own.

import { attachedText, contentParts, textOf } from '../chatContent.ts';
import type { ContentPart } from '../types.ts';
import { INJECTION_PATTERNS } from './injectionPatterns/index.ts';
import { foldPattern, normalizeForMatching } from './matchingText.ts';
import { compilePatterns, DEFAULT_MAX_ATTACHMENT_TEXT, DEFAULT_MAX_INPUT_LENGTH } from './policy.ts';
import type { GuardPolicy, QuestionVerdict } from './policy.ts';

export { INJECTION_PATTERNS, normalizeForMatching };
export type { InjectionPattern } from './injectionPatterns/index.ts';

const BASE64_BLOB = /[A-Za-z0-9+/=]{100,}/;

// The site's patterns, read as a question is: a string with the Unicode flag, since it may name letters of any
// script, and the letters of every pattern folded as `normalizeForMatching` folds the question's, its character
// classes and their ranges kept as the site wrote them (`foldPattern`).
export function compileQuestionPatterns(patterns: GuardPolicy['questionPatterns']): RegExp[] {
  return compilePatterns(patterns, 'iu').map((re) => new RegExp(foldPattern(re.source, re.flags), re.flags));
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
  return matchInjection(question, compileQuestionPatterns(policy.questionPatterns));
}

// The first pattern that reads an injection in `text`: a built in one by its name, a site's one as `site:` and
// its source.
function matchInjection(text: string, site: RegExp[]): QuestionVerdict {
  const normalized = normalizeForMatching(text);
  const found = (re: RegExp) => re.test(text) || re.test(normalized);
  const hit = INJECTION_PATTERNS.find(({ re }) => found(re));
  if (hit) {
    return { ok: false, reason: 'injection', pattern: hit.name };
  }
  const own = site.find(found);
  return own ? { ok: false, reason: 'injection', pattern: `site:${own.source}` } : { ok: true };
}

function validateAttachedText(texts: string[], policy: GuardPolicy): QuestionVerdict {
  const length = texts.reduce((total, text) => total + text.length, 0);
  if (length > (policy.maxAttachmentText ?? DEFAULT_MAX_ATTACHMENT_TEXT)) {
    return { ok: false, reason: 'too-long' };
  }
  const site = compileQuestionPatterns(policy.questionPatterns);
  for (const text of texts) {
    const verdict = matchInjection(text, site);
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
