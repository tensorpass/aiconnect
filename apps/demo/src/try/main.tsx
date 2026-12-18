// The try page has its own entry point. It never creates a wallet client or reads the main demo's saved account.

import { StrictMode, useEffect, useState } from 'react';
import type { Locale } from '@tensorpass/aiconnect-react';
import { createRoot } from 'react-dom/client';
import '@fontsource/reddit-sans/400.css';
import '@fontsource/reddit-sans/600.css';
import '@fontsource/reddit-sans/700.css';
import '@fontsource/noto-sans-arabic/400.css';
import '@fontsource/noto-sans-hebrew/400.css';
import { LANGUAGES, readSettings } from '../modules/playgroundSettings.ts';
import { BOOKS } from '../bookCatalog.ts';
import { SHOP_COPY } from '../modules/shopCopy.ts';
import { COPY } from './copy.ts';
import { Shelf } from './Shelf.tsx';
import { useVisit } from './useVisit.ts';
import './visit.css';

interface Language {
  lang: Locale;
  change: (locale: Locale) => void;
}

function Header({ lang, change }: Language) {
  const copy = COPY[lang];
  return (
    <header>
      <span className="brand">
        <svg viewBox="0 0 36 36" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 9q8 0 15 5 7-5 15-5v19q-8 0-15 4-7-4-15-4zM18 14v18" />
          <path d="m18 1 1.8 4.2L24 7l-4.2 1.8L18 13l-1.8-4.2L12 7l4.2-1.8Z" fill="currentColor" stroke="none" />
        </svg>
        {SHOP_COPY[lang].shopName}
      </span>
      <div className="options">
        <span className="local">{copy.local}</span>
        <select aria-label={copy.language} value={lang}
          onChange={(event) => change(event.target.value as Locale)}>
          {LANGUAGES.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
        </select>
      </div>
    </header>
  );
}

type Controls = ReturnType<typeof useVisit>;

function Choices({ send, lang }: Pick<Controls, 'send'> & { lang: Locale }) {
  const shop = SHOP_COPY[lang];
  return (
    <>
      <h2>{shop.intro}</h2>
      {shop.suggestions.map((text, prompt) => (
        <button type="button" className="suggestion" key={text} onClick={() => send({ prompt })}>
          {text}<span aria-hidden="true">→</span>
        </button>
      ))}
      <button type="button" className="fault" onClick={() => send({ prompt: 0, fail: true })}>
        {COPY[lang].fail}
      </button>
    </>
  );
}

function Turn({ visit, reset, send, lang }: Controls & { lang: Locale }) {
  const shop = SHOP_COPY[lang];
  const copy = COPY[lang];
  const { action, call, result, decide, answer, book, busy, failure } = visit;
  if (!action) {
    return <Choices lang={lang} send={send} />;
  }
  const { prompt, order } = action;
  const item = order && BOOKS.find((entry) => entry.title === order);
  return (
    <>
      {item ? (
        <div className="order">
          <strong><bdi>{item.title}</bdi> × 1</strong>
          <span><bdi>{item.author}</bdi> · {shop.pages(item.pages)}</span>
        </div>
      ) : <p className="prompt">{shop.suggestions[prompt]}</p>}
      {call && (
        <details key={call.id}>
          <summary><code>{call.name}</code></summary>
          <pre dir="ltr">
            {JSON.stringify(call.arguments, null, 2)}
            {result && '\n→ ' + JSON.stringify(JSON.parse(result), null, 2)}
          </pre>
        </details>
      )}
      <div role="status" aria-busy={Boolean(busy && !decide)} className="reply">
        {decide ? copy.question : answer}
        {busy && !decide && <span className="cursor" />}
      </div>
      {failure && <p role="alert">{failure === 'timeout' ? copy.error : copy.problem}</p>}
      <div className="actions">
        {decide && <>
          <button type="button" className="primary" onClick={() => decide('approve')}>{copy.approve}</button>
          <button type="button" onClick={() => decide('decline')}>{copy.decline}</button>
        </>}
        {!busy && book && !failure && (
          <button type="button" className="primary" onClick={() => send({ prompt, order: book })}>
            {copy.order} <bdi>{book}</bdi>
          </button>
        )}
        {failure === 'timeout' && (
          <button type="button" className="primary" onClick={() => send({ prompt })}>{copy.retry}</button>
        )}
        {(!busy || !order) && <button type="button" onClick={reset}>{busy ? copy.stop : copy.reset}</button>}
      </div>
    </>
  );
}

function Visit({ lang, change }: Language) {
  const shop = SHOP_COPY[lang];
  const copy = COPY[lang];
  const controls = useVisit(shop, copy);
  return (
    <>
      <Header lang={lang} change={change} />
      <main>
        <section>
          <div className="label">AI Connect</div>
          <h1>{shop.heading}</h1>
          <p>{copy.intro}</p>
          <Shelf selected={controls.visit.action?.prompt} />
        </section>
        <section className="chat" aria-label={shop.intro}>
          <svg width="35" height="35" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true">
            <path d="M15 5Q17 18 30 20 17 22 15 35 13 22 0 20 13 18 15 5" />
            <path d="M29 0Q30 6 36 7 30 8 29 14 28 8 22 7 28 6 29 0" />
          </svg>
          <Turn lang={lang} {...controls} />
        </section>
      </main>
    </>
  );
}

function Page() {
  const [lang, change] = useState(() => readSettings(location.search).lang);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' || lang === 'he' ? 'rtl' : 'ltr';
  }, [lang]);
  return <Visit key={lang} lang={lang} change={change} />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Page /></StrictMode>);
