// The conversation as a Markdown file the visitor downloads: the module's title, then each turn's
// question and answer as they were written, so the answer's own Markdown survives. An attachment is
// listed by its name alone, never carried into the file, and a turn whose answer is not finished is
// marked as such. The file is built in the page from what it already shows and downloaded from a
// Blob, so nothing is uploaded and the site never receives the conversation through it: the visitor
// answered with their own AI account, and the record of it is theirs to take.

export interface TranscriptTurn {
  question: string;
  attachments?: readonly { name: string }[];
  answer: string;
  stopped?: boolean;
  failed?: boolean;
}

export interface Transcript {
  title: string;
  turns: readonly TranscriptTurn[];
  // The question asked before the visitor's AI connected, still waiting to go out.
  pendingQuestion?: { text: string; attachments?: readonly { name: string }[] } | null;
  // Whether the last turn's answer is still coming, so the file marks it as the answer so far.
  answering?: boolean;
}

// The text as written, without the blank lines around it, which the file's own spacing replaces.
function written(text: string): string {
  return text.replace(/^(?:[ \t]*\n)+/, '').trimEnd();
}

// A file name in a code span, so Markdown reads it as the name it is, brackets and stars included.
// The span's fence is longer than any run of backticks in the name, and a space keeps a backtick at
// either end of the name inside the span.
function namedFile(name: string): string {
  const runs = name.match(/`+/g) ?? [];
  const fence = '`'.repeat(Math.max(...runs.map((run) => run.length), 0) + 1);
  const pad = name.startsWith('`') || name.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${name}${pad}${fence}`;
}

function questionOf(text: string, attachments?: readonly { name: string }[]): string[] {
  const lines = ['## You', ''];
  if (written(text)) {
    lines.push(written(text), '');
  }
  for (const attachment of attachments ?? []) {
    lines.push(`- Attached file: ${namedFile(attachment.name)}`);
  }
  if (attachments?.length) {
    lines.push('');
  }
  return lines;
}

// What stands under a turn's answer, or in its place: a note when the answer is not the whole
// answer, so the file never reads as more complete than the conversation was.
function answerNote(turn: TranscriptTurn, answering: boolean): string | null {
  if (turn.failed) {
    return written(turn.answer) ? '_(This answer failed.)_' : '_(No answer — the answer failed.)_';
  }
  if (turn.stopped) {
    return '_(Answer stopped.)_';
  }
  if (answering) {
    return written(turn.answer)
      ? '_(Still answering — this is the answer so far.)_'
      : '_(Still answering.)_';
  }
  return written(turn.answer) ? null : '_(No answer yet.)_';
}

function turnOf(turn: TranscriptTurn, answering: boolean): string[] {
  const lines = [...questionOf(turn.question, turn.attachments), '## Assistant', ''];
  const note = answerNote(turn, answering);
  if (written(turn.answer)) {
    lines.push(written(turn.answer), '');
  }
  if (note) {
    lines.push(note, '');
  }
  return lines;
}

/** The conversation as Markdown: its title, then each turn, then the question still waiting. */
export function transcriptMarkdown({ title, turns, pendingQuestion, answering = false }: Transcript): string {
  const heading = title.replace(/\s+/g, ' ').trim() || 'AI Connect chat';
  const lines = [`# ${heading}`, ''];
  turns.forEach((turn, index) => {
    lines.push(...turnOf(turn, answering && index === turns.length - 1));
  });
  if (pendingQuestion) {
    lines.push(...questionOf(pendingQuestion.text, pendingQuestion.attachments));
    lines.push('## Assistant', '', '_(Not sent yet.)_', '');
  }
  return lines.join('\n');
}

/** The downloaded file's name, with the day of the export in the visitor's own time zone. */
export function transcriptFileName(date: Date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `aiconnect-chat-${date.getFullYear()}-${month}-${day}.md`;
}

/** Downloads the conversation as a Markdown file, built and handed over in this page alone. */
export function downloadTranscript(transcript: Transcript): void {
  const blob = new Blob([transcriptMarkdown(transcript)], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = transcriptFileName();
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
