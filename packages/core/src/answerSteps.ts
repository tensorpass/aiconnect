// The answer of a turn as the visitor reads it: the text the model writes before a tool call and the text
// it writes after the result are two paragraphs, where streaming them end to end ran a sentence into the
// next one ("how it works.You start"). The React hooks build the answer they show with it, and the answer
// guard reads the streamed text with it, so the guard reads the answer as the page shows it.

const ENDS_IN_SPACE = /\s$/;

// What a streamed piece adds to the answer. The first piece of a step that follows a tool call opens a new
// paragraph, unless the answer is still empty or already ends in white space.
export function answerPiece(answer: string, delta: string, newStep: boolean): string {
  return !newStep || !answer || ENDS_IN_SPACE.test(answer) ? delta : `\n\n${delta}`;
}

// The answer with a streamed piece added.
export function appendAnswer(answer: string, delta: string, newStep: boolean): string {
  return answer + answerPiece(answer, delta, newStep);
}
