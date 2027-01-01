// The bookshop demo's landing page: a centered storefront card showing the catalog and sample mood
// prompts before connecting, and switching to the chat hook or an AI SDK once the visitor connects.

import { useState } from 'react';
import { ConnectButton, useAiChat, useAiConnect } from '@tensorpass/aiconnect-react';
import { BOOKS } from './bookCatalog.ts';
import type { Book } from './bookCatalog.ts';
import { ChatView } from './ChatView.tsx';
import { demoTools } from './demoTools.ts';
import { SegmentedControl } from './SegmentedControl.tsx';
import { SdkMode } from './sdkMode/SdkMode.tsx';

const SYSTEM = 'You recommend books from this site\'s catalog. Always search the catalog before recommending.';

// The two ways a site talks to the visitor's AI: our chat hook, or the AI SDK it already uses.
const MODES = [
  { id: 'hook', label: 'Chat hook' },
  { id: 'sdk', label: 'SDK mode' },
];

// Example mood prompts visitors can click before connecting to open the Connect your AI modal.
const MOOD_PROMPTS = [
  'Cozy rainy-day mystery',
  'Fast-paced sci-fi',
  'A calm book for tonight',
];

const PREVIEW_BOOKS = BOOKS.slice(0, 4);

function Hero() {
  return (
    <header className="hero">
      <span className="hero-badge">@tensorpass/aiconnect Demo</span>
      <h1>Bookshop demo</h1>
      <p className="hero-subtitle">
        Ask our AI bookseller for a recommendation powered by your own AI account.
      </p>
    </header>
  );
}

function Connection() {
  const { state, client } = useAiConnect();
  if (state.status === 'connected') {
    return (
      <p className="status">
        Connected with {state.providerName}{state.model ? ` (${state.model})` : ''}{' '}
        <button type="button" onClick={() => client.disconnect()}>{state.account ? 'Sign out' : 'Disconnect'}</button>
      </p>
    );
  }
  return <ConnectButton />;
}

function BookPreviewCard({ book }: { book: Book }) {
  return (
    <li className="preview-book">
      <div className="preview-cover" style={{ backgroundColor: book.cover }} aria-hidden="true">
        <span>{book.title}</span>
      </div>
      <div className="preview-meta">
        <span className="preview-title">{book.title}</span>
        <span className="preview-author">{book.author}</span>
        <div className="preview-footer">
          <span className="preview-genre">{book.mood[0]}</span>
          <span className="preview-pages">{book.pages} pp.</span>
        </div>
      </div>
    </li>
  );
}

function StorefrontPreview() {
  const { openPicker } = useAiConnect();
  return (
    <section className="preview" aria-label="Bookshop preview">
      <p className="preview-hint">Connect your AI to ask for a book that fits your mood.</p>
      <div className="prompt-chips" role="group" aria-label="Sample mood prompts">
        {MOOD_PROMPTS.map((prompt) => (
          <button key={prompt} type="button" className="prompt-chip" onClick={openPicker}>
            {prompt}
          </button>
        ))}
      </div>
      <h2 className="preview-heading">From the shelf</h2>
      <ul className="preview-grid">
        {PREVIEW_BOOKS.map((book) => <BookPreviewCard key={book.title} book={book} />)}
      </ul>
    </section>
  );
}

function HookChat() {
  const chat = useAiChat({ system: SYSTEM, tools: demoTools });
  return <ChatView {...chat} />;
}

function Chats() {
  const { state } = useAiConnect();
  const [mode, setMode] = useState(MODES[0].id);
  if (state.status !== 'connected') {
    return <StorefrontPreview />;
  }
  return (
    <>
      <SegmentedControl label="Mode" options={MODES} value={mode} onChange={setMode} />
      {mode === 'hook' ? <HookChat /> : <SdkMode system={SYSTEM} />}
    </>
  );
}

export function App() {
  return (
    <div className="page">
      <main className="card">
        <Hero />
        <div className="connection-slot">
          <Connection />
        </div>
        <Chats />
      </main>
    </div>
  );
}
