// The demo's chat: the turns with their tool calls and streamed answer, the error, and the form.
// The chat hook and SDK mode both render it.

import { useState } from 'react';
import type { FormEvent } from 'react';
import type { ChatTurn } from '@tensorpass/aiconnect-react';

export interface ChatViewProps {
  turns: ChatTurn[];
  busy: boolean;
  // Whether a question sent now gets an answer. The last free answer can still stream when this turns
  // false, so the form (with Stop) stays while busy; after it, the form gives way to the connect line
  // and the conversation stays.
  answering: boolean;
  error: string | null;
  send: (question: string) => void;
  stop: () => void;
}

export function ChatView({ turns, busy, answering, error, send, stop }: ChatViewProps) {
  const [question, setQuestion] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    send(question);
    setQuestion('');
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
        </article>
      ))}
      {error ? <p className="error">{error}</p> : null}
      {answering || busy ? (
        <form onSubmit={submit}>
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="A calm book for tonight"
          />
          <button type="submit" disabled={busy}>Ask</button>
          {busy ? <button type="button" onClick={stop}>Stop</button> : null}
        </form>
      ) : (
        <p>Connect your AI to ask for a book that fits your mood.</p>
      )}
    </section>
  );
}
