// The demo's chat: the turns with their tool calls and streamed answer, the error, and the form.
// The chat hook and SDK mode both render it.

import { useState } from 'react';
import type { FormEvent } from 'react';
import type { ChatTurn } from '@tensorpass/aiconnect-react';

export interface ChatViewProps {
  turns: ChatTurn[];
  busy: boolean;
  error: string | null;
  send: (question: string) => void;
  stop: () => void;
  dropFailedTurn?: () => void;
}

export function ChatView({ turns, busy, error, send, stop, dropFailedTurn }: ChatViewProps) {
  const [question, setQuestion] = useState('');
  const lastTurn = turns.at(-1);
  const canRetry = Boolean(!busy && dropFailedTurn && lastTurn?.failed && !lastTurn.answer);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    send(question);
    setQuestion('');
  };

  const retry = () => {
    if (busy || !dropFailedTurn || !lastTurn?.failed || lastTurn.answer) {
      return;
    }
    dropFailedTurn();
    send(lastTurn.question);
  };

  return (
    <section>
      {turns.map((turn, index) => (
        <article key={index} className="turn">
          <p className="question">{turn.question}</p>
          {turn.tools.map(({ call, result }) => (
            <pre key={call.id} className="tool">{call.name}({JSON.stringify(call.arguments)}) → {result ?? '…'}</pre>
          ))}
          <p className="answer">{turn.answer}</p>
          {turn.failed ? <p className="failed">Did not answer — omitted from conversation history.</p> : null}
        </article>
      ))}
      {error ? (
        <div className="error" role="alert">
          <p>{error}</p>
          {canRetry ? <button type="button" onClick={retry}>Try again</button> : null}
        </div>
      ) : null}
      <form onSubmit={submit}>
        <input
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="A calm book for tonight"
        />
        <button type="submit" disabled={busy}>Ask</button>
        {busy ? <button type="button" onClick={stop}>Stop</button> : null}
      </form>
    </section>
  );
}
