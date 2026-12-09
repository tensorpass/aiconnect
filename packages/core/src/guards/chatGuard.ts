// The guards of one conversation, created when it starts: its salt, what the visitor typed and what the
// site's tools returned so far, and the site's policy. The conversation loop asks it to check each
// question and each answer, and to put the instructions and the tool results in their envelopes on the
// way to the model, with each attached text file in its own. The interface asks it which links of an answer
// it may draw and which tools it shows.

import { attachedText, fileText, textOf } from '../chatContent.ts';
import type { ChatMessage, ContentPart, UserMessage } from '../types.ts';
import { linkAllowed, validateAnswer, validateAnswerSince } from './answerGuard.ts';
import type { AnswerContext } from './answerGuard.ts';
import { attachmentEnvelope, newSalt, systemPrompt, toolResultEnvelope } from './envelopes.ts';
import { compilePatterns } from './policy.ts';
import type { AnswerStop, AnswerVerdict, GuardPolicy, QuestionStop, QuestionVerdict } from './policy.ts';
import { compileQuestionPatterns, validateContent } from './questionGuard.ts';

export interface ChatGuard {
  readonly salt: string;
  readonly policy: GuardPolicy;
  // The messages as the model reads them: the instructions, each tool result and each attached text file
  // in their envelopes.
  forModel(messages: ChatMessage[]): ChatMessage[];
  // Notes what the visitor typed and attached and what the tools returned in these messages, which the
  // answers may repeat.
  remember(messages: ChatMessage[]): void;
  checkQuestion(question: string | ContentPart[]): QuestionVerdict;
  // `partial` while the answer still streams.
  checkAnswer(answer: string, partial?: boolean): AnswerVerdict;
  linkAllowed(href: string): boolean;
  toolVisible(name: string): boolean;
}

// A question or an answer the guards stopped. The interface shows the site's safe answer in its place.
export class GuardStop extends Error {
  readonly stage: 'question' | 'answer';
  readonly reason: QuestionStop | AnswerStop;

  constructor(stage: 'question' | 'answer', reason: QuestionStop | AnswerStop) {
    super(`The ${stage} was stopped by a guard (${reason})`);
    this.name = 'GuardStop';
    this.stage = stage;
    this.reason = reason;
  }
}

// The characters of an answer a streaming guard reads again before the new text: a tag, an image or an
// address that started before it is read from the start of its word.
const STREAM_OVERLAP = 2048;
// The marks of the answer already read, checked instead of the whole prefix on every delta: the guard trusts
// a caller that appends to the answer it showed before, as `runConversation` does.
const STREAM_SAMPLE = 64;
// The longest line whose start is read again: the start holds a reference definition or an HTML tag that
// crosses the boundary. A longer line is read from the start of its word instead.
const STREAM_LINE_LIMIT = 4096;
const NOT_SPACE = /\S/;

// A visitor's message with each attached text file as text in its envelope. A PDF and an image reach the
// model as they are.
function enveloped(salt: string, message: UserMessage): UserMessage {
  if (typeof message.content === 'string') {
    return message;
  }
  return {
    ...message,
    content: message.content.map((part) => {
      const text = part.type === 'file' ? fileText(part) : null;
      return text === null || part.type !== 'file'
        ? part
        : { type: 'text', text: attachmentEnvelope(salt, part.name, text) };
    }),
  };
}

function forModel(salt: string, policy: GuardPolicy, messages: ChatMessage[]): ChatMessage[] {
  return messages.map((message) => {
    switch (message.role) {
      case 'system':
        return { role: 'system', content: systemPrompt({ salt, instructions: message.content, policy }) };
      case 'tool':
        return { ...message, content: toolResultEnvelope(salt, message.content) };
      case 'user':
        return enveloped(salt, message);
      default:
        return message;
    }
  });
}

// The text a conversation's answer guard keeps between the deltas of an answer: what the visitor and the tools
// said, the link verdicts read so far, and the answer read so far.
class AnswerReading {
  private readonly salt: string;
  private readonly policy: GuardPolicy;
  private readonly typed: string[] = [];
  private readonly returned: string[] = [];
  private readonly seen = new WeakSet<ChatMessage>();
  // The verdicts of the answer's links, so a link is judged once.
  private readonly linkVerdicts = new Map<string, boolean>();
  private visitorText = '';
  private visitorTextCompact = '';
  private checkedLength = 0;
  private checkedHead = '';
  private checkedTail = '';

  constructor(salt: string, policy: GuardPolicy) {
    this.salt = salt;
    this.policy = policy;
  }

  private context(partial = false): AnswerContext {
    return {
      salt: this.salt,
      policy: this.policy,
      visitorText: this.visitorText,
      visitorTextCompact: this.visitorTextCompact,
      linkVerdicts: this.linkVerdicts,
      toolResults: this.returned,
      origin: globalThis.location?.origin,
      partial,
    };
  }

  remember(messages: ChatMessage[]): void {
    let changed = false;
    let visitorChanged = false;
    for (const message of messages.filter((item) => !this.seen.has(item))) {
      this.seen.add(message);
      changed = true;
      if (message.role === 'user') {
        visitorChanged = true;
        this.typed.push(textOf(message.content), ...attachedText(message.content));
      } else if (message.role === 'tool') {
        this.returned.push(message.content);
      }
    }
    if (visitorChanged) {
      this.visitorText = this.typed.join('\n');
      this.visitorTextCompact = this.visitorText.toLowerCase().replace(/\s+/g, '');
    }
    // A result or a question can make a link allowed that was refused before.
    if (changed) {
      this.linkVerdicts.clear();
    }
  }

  checkAnswer(answer: string, partial?: boolean): AnswerVerdict {
    if (!partial) {
      this.markRead(answer);
      return validateAnswer(answer, this.context(false));
    }
    // The answer only grows between checks; an answer replaced instead is read from its start.
    const kept = this.checkedLength === 0 || (
      answer.length >= this.checkedLength
      && answer.slice(0, this.checkedHead.length) === this.checkedHead
      && answer.slice(this.checkedLength - this.checkedTail.length, this.checkedLength) === this.checkedTail
    );
    if (!kept) {
      this.checkedLength = 0;
    }
    let from = Math.max(0, this.checkedLength - STREAM_OVERLAP);
    // An address has no white space, so its word's start holds the whole of one that crosses the boundary.
    while (from > 0 && NOT_SPACE.test(answer[from - 1])) {
      from -= 1;
    }
    // A reference definition, a Markdown image or an HTML tag starts at its line; a short line is read from
    // its start, while a long one is left to the word's start so a single-line answer stays linear.
    if (from > 0) {
      const lineStart = answer.lastIndexOf('\n', from - 1) + 1;
      if (from - lineStart <= STREAM_LINE_LIMIT) {
        from = lineStart;
      }
    }
    // The policy patterns still read the whole answer: a site's pattern may span any distance.
    const verdict = validateAnswerSince(answer, this.context(true), from);
    if (verdict.ok) {
      this.markRead(answer);
    }
    return verdict;
  }

  allows(href: string): boolean {
    return linkAllowed(href, this.context());
  }

  private markRead(answer: string): void {
    this.checkedLength = answer.length;
    this.checkedHead = answer.slice(0, Math.min(STREAM_SAMPLE, answer.length));
    this.checkedTail = answer.slice(Math.max(0, answer.length - STREAM_SAMPLE));
  }
}

export function createChatGuard(policy: GuardPolicy = {}): ChatGuard {
  // Read once here, so a pattern that is not a valid regular expression fails when the chat starts.
  compilePatterns([...policy.denyPatterns ?? [], ...policy.withholdPatterns ?? []]);
  compileQuestionPatterns(policy.questionPatterns);
  const salt = newSalt();
  const reading = new AnswerReading(salt, policy);
  return {
    salt,
    policy,
    forModel: (messages) => forModel(salt, policy, messages),
    remember: (messages) => reading.remember(messages),
    checkQuestion: (question) => validateContent(question, policy),
    checkAnswer: (answer, partial) => reading.checkAnswer(answer, partial),
    linkAllowed: (href) => reading.allows(href),
    toolVisible: (name) => !policy.visibleTools || policy.visibleTools.includes(name),
  };
}
