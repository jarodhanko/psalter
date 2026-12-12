import { useState } from 'react';
import { revisedPsalterBookId } from '../../domain/revisedPsalterIdentity';
import './BookShelf.css';

type BookChoice = { id: string; displayName: string };

const coverArt: Record<string, { color: string; imprint: string; lines: string }> = {
  'psalter-1912': { color: 'burgundy', imprint: '1912', lines: 'M5 5c4 0 9-2 13 2l-4 10H8L5 5Zm3 2 2 8m2-9 1 9m3-8-1 7M7 20h10' },
  [revisedPsalterBookId]: { color: 'indigo', imprint: '2025', lines: 'M12 7C9 4 5 4 3 5v12c3-1 7 0 9 2 2-2 6-3 9-2V5c-2-1-6-1-9 2v12M6 8l3 1m6 0 3-1' },
  'traditional-christian-hymns': { color: 'forest', imprint: 'HYMNS', lines: 'M12 4v15M6 9h12M8 20h8M5 15l-2 2m16-2 2 2' },
  'christian-hymns-contemporary': { color: 'sienna', imprint: 'HYMNS', lines: 'm9 16 0-9 10-3v10M9 16c0 4-6 4-6 1 0-2 4-3 6-1Zm10-2c0 4-6 4-6 1 0-2 4-3 6-1ZM9 9l10-3' },
};

export default function BookShelf({ books, currentId, onSelect, error }: {
  books: readonly BookChoice[];
  currentId: string;
  onSelect: (id: string) => Promise<void>;
  error?: string;
}) {
  const [pending, setPending] = useState('');
  const choices = books.some(book => book.id === revisedPsalterBookId) ? books : [
    ...books.slice(0, 1),
    { id: revisedPsalterBookId, displayName: 'Psalter 2025 (partial)' },
    ...books.slice(1),
  ];

  return <fieldset className="book-shelf">
    <legend>Songbooks</legend>
    <div className="book-shelf__grid">
      {choices.map(book => {
        const revised = book.id === revisedPsalterBookId;
        const current = book.id === currentId;
        const title = revised ? 'Psalter 2025' : book.id === 'psalter-1912' ? 'The Psalter (1912)' : book.displayName;
        const art = coverArt[book.id] ?? coverArt['traditional-christian-hymns'];
        return <button key={book.id} type="button" className="book-shelf__choice" aria-current={current ? 'true' : undefined}
          aria-disabled={pending ? true : undefined} onClick={async () => {
            if (current || pending) return;
            setPending(title);
            try { await onSelect(book.id); } finally { setPending(''); }
          }}>
          <span className="book-shelf__cover" data-cover={art.color} aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" focusable="false"><path d={art.lines} /></svg>
            <span>{art.imprint}</span>
          </span>
          <span className="book-shelf__title">{title}</span>
          <span className="book-shelf__state">{current ? <span aria-hidden="true">Selected</span> : null}{revised && <span>Partial</span>}</span>
        </button>;
      })}
    </div>
    <p className="visually-hidden" role="status">{pending ? 'Opening ' + pending + '.' : ''}</p>
    {error && <p className="notice error" role="alert">{error}</p>}
  </fieldset>;
}
