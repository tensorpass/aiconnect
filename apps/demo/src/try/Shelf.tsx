// Original jackets for the three books the shop recommends. The chosen book stays on the shelf as the chat runs.

import { BOOKS } from '../bookCatalog.ts';

const titles = ['Piranesi', 'Project Hail Mary', 'The Hobbit'];

function Jacket({ index }: { index: number }) {
  if (index === 0) {
    return (
      <svg viewBox="0 0 120 118" fill="none" stroke="currentColor">
        <circle cx="60" cy="58" r="13" fill="#edb46e" stroke="none" />
        {[0, 7, 14, 21].map((x) => (
          <path key={x} d={`M${12 + x} 93V56a${48 - x} ${48 - x} 0 0 1 ${96 - x * 2} 0V93`} />
        ))}
        {[0, 5, 10, 15, 20].map((y) => <path key={y} d={`M0 ${89 + y}q30 -8 60 0t60 0`} />)}
      </svg>
    );
  }
  if (index === 1) {
    return (
      <svg viewBox="0 0 120 118" fill="none" stroke="currentColor">
        <circle cx="60" cy="60" r="27" stroke="none" fill="#f3a267" />
        {[15, 29, 43].map((r) => (
          <ellipse key={r} cx="60" cy="60" rx="64" ry={r} transform="rotate(-43 60 60)" />
        ))}
        <circle cx="22" cy="80" r="5" fill="#fff5c3" />
        <path d="M22 8v16m-8-8h16m61 76v10m-5-5h10M56 2v5m-2.5-2.5h5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 118" fill="none" stroke="currentColor">
      <circle cx="76" cy="33" r="23" fill="#f2bc66" stroke="none" />
      <path d="M0 72 40 20 85 77 103 55 120 74V118H0Z" fill="#25544d" />
      <path d="M0 81 40 20 24 68 43 50 51 71 35 85M0 97 70 48 120 87" />
      {[0, 6, 12, 18, 24].map((y) => <path key={y} d={`M0 ${83 + y}Q30 ${104 + y} 120 ${86 + y}`} />)}
    </svg>
  );
}

export function Shelf({ selected }: { selected?: number }) {
  return (
    <div className="shelf" dir="ltr" aria-hidden="true">
      {titles.map((title, index) => (
        <div className="jacket" key={title} data-picked={selected === index}>
          <b>{title}</b>
          <Jacket index={index} />
          <small>{BOOKS.find((book) => book.title === title)?.author}</small>
        </div>
      ))}
    </div>
  );
}
