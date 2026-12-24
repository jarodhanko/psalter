import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { SongbookCatalogSong } from '../../domain/songbook';
import type { SongbookPackage } from '../../domain/songbookPackage';
import { revisedPsalterBookId, revisedSettingLabel, revisedSettingNumber } from '../../domain/revisedPsalterIdentity';
import { variantLabel } from '../../domain/scoreLabels';
import { topicLabels, topicSeeds, type TopicId, type TopicSeed } from './topicsSeed';
import { isUpdateBusy, subscribeUpdateBusy } from '../pwa/updateSession';
import { loadVerifiedTopicSource, topicEligible, topicSourceKey, type TopicShuffleScope } from './topicSource';
import './TopicsPanel.css';

type TopicMatch = { book: SongbookPackage; song: SongbookCatalogSong; seed: TopicSeed };
const keyOf = topicSourceKey;
const collator = new Intl.Collator('en', {numeric:true,sensitivity:'base'});
const bookOrder = ['psalter-1912','psalter-revised-2025','traditional-christian-hymns','christian-hymns-contemporary'];
const printedNumber = ({book,song}: TopicMatch) => revisedSettingNumber(book.id,song.id,song.number) + (book.id !== 'psalter-revised-2025' ? song.variant : '');

// Display only: keep the catalog identity and the existing numeric sort key.
// The revised book's letter is part of its printed setting code, not a tune suffix.
const displayNumber = ({book,song}: TopicMatch) => book.id === revisedPsalterBookId
  ? revisedSettingLabel(song.id)
  : [String(song.number), variantLabel(song.variant)].filter(Boolean).join(' · ');

/** The catalog is already available to Library. A public/subset build simply
 * omits unavailable members; never fetch other books or reveal held text here. */
export function matchTopics(books: readonly SongbookPackage[]): TopicMatch[] {
  const catalog = new Map(books.map(book => [book.id, {book, songs: new Map(book.songs.map(song=>[song.id,song]))}]));
  return topicSeeds.flatMap(seed => {
    const source = catalog.get(seed[0]);
    const book = source?.book;
    const song = source?.songs.get(seed[1]);
    return book && song && topicEligible(song) && !book.movedSongs?.some(move => move.songId === song.id)
      ? [{ book, song, seed }] : [];
  });
}

export function TopicsPanel({ books, visible, onOpen, onPrepareShuffle }: {
  books: readonly SongbookPackage[]; visible: boolean;
  onOpen: (book: SongbookPackage, song: SongbookCatalogSong) => void;
  onPrepareShuffle: (scope: TopicShuffleScope, opener: HTMLButtonElement) => void;
}) {
  const shuffleBusy = useSyncExternalStore(subscribeUpdateBusy, () => isUpdateBusy('shuffle'));
  const [topic,setTopic] = useState<TopicId|'all'>('all');
  const [bookId,setBookId] = useState('all');
  const [sort,setSort] = useState<'number'|'title'>('number');
  const [visibleCount,setVisibleCount] = useState(50);
  const [busy,setBusy] = useState<string>();
  const [rejected,setRejected] = useState<ReadonlySet<string>>(() => new Set());
  const [notice,setNotice] = useState('');
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);
  useEffect(() => { if (!visible) { request.current++; setBusy(undefined); } }, [visible]);
  const matches = useMemo(() => matchTopics(books).filter(row => !rejected.has(keyOf(row))), [books,rejected]);
  const bookMatches = useMemo(() => bookId === 'all' ? matches : matches.filter(row => row.book.id === bookId), [matches,bookId]);
  const topicCounts = useMemo(() => {
    const counts = new Map<TopicId,number>();
    for (const row of bookMatches) for (const id of row.seed[3]) counts.set(id,(counts.get(id) ?? 0) + 1);
    return counts;
  }, [bookMatches]);
  const rows = useMemo(() => bookMatches.filter(row => topic==='all' || row.seed[3].includes(topic))
    .sort((a,b) => (sort==='title' ? collator.compare(a.song.title??'',b.song.title??'') : 0) || bookOrder.indexOf(a.book.id)-bookOrder.indexOf(b.book.id) || collator.compare(printedNumber(a),printedNumber(b)) || collator.compare(a.song.id,b.song.id)), [bookMatches,topic,sort]);
  const shuffleCount = useMemo(() => new Set(rows.map(row => row.seed[2])).size, [rows]);
  const invalidate = () => { request.current++; setBusy(undefined); setNotice(''); setVisibleCount(50); };
  const open = async (row: TopicMatch) => {
    const ticket = ++request.current, href = location.href;
    setNotice(''); setBusy(keyOf(row));
    try {
      const valid = await loadVerifiedTopicSource({book: row.book, song: row.song, sourceSha256: row.seed[2]});
      if (ticket!==request.current || href!==location.href) return;
      if (!valid) {
        setRejected(old => new Set([...old,keyOf(row)]));
        setNotice('This setting no longer matches its reviewed topic source. It remains available in its original book if admitted.');
        return;
      }
      onOpen(row.book,row.song);
    } catch {
      if (ticket===request.current && href===location.href) setNotice('Could not verify the score. Try again when its book is available.');
    } finally { if (ticket===request.current) setBusy(undefined); }
  };
  return <section className="topics-panel" aria-label="Curated topics">
    <p className="topics-description">Browse {matches.length} reviewed settings across books. Each opens its original score; untagged songs are still available in Books.</p>
    <div className="topics-filters">
      <div className="topics-field"><label htmlFor="topics-filter">Topic</label><select id="topics-filter" value={topic} onChange={e => { invalidate(); setTopic(e.target.value as TopicId|'all'); }}>
        <option value="all">All topics ({bookMatches.length})</option>
        {Object.entries(topicLabels).filter(([id])=>matches.some(row=>row.seed[3].includes(id as TopicId))).map(([id,label]) => <option key={id} value={id}>{label} ({topicCounts.get(id as TopicId) ?? 0})</option>)}
      </select></div>
      <div className="topics-field"><label htmlFor="topics-book">Book</label><select id="topics-book" value={bookId} onChange={e => { invalidate(); setBookId(e.target.value); }}>
        <option value="all">All books</option>
        {books.filter(book=>matches.some(row=>row.book.id===book.id)).map(book=><option key={book.id} value={book.id}>{book.displayName}</option>)}
      </select></div>
      <div className="topics-field"><label htmlFor="topics-sort">Sort by</label><select id="topics-sort" value={sort} onChange={e=>{invalidate();setSort(e.target.value as 'number'|'title')}}><option value="number">Book and number</option><option value="title">Title A–Z</option></select></div>
      <button type="button" className="text-button" disabled={topic==='all'&&bookId==='all'&&sort==='number'} onClick={()=>{invalidate();setTopic('all');setBookId('all');setSort('number');}}>Clear filters</button>
    </div>
    <p className="topics-count" role="status">{rows.length} {rows.length===1?'setting':'settings'}{topic!=='all' ? ` of ${bookMatches.length}` : ''}{shuffleCount !== rows.length ? ` · ${shuffleCount} distinct scores` : ''}</p>
    {rows.length > 0 && <button className="topic-shuffle-button" type="button" disabled={shuffleBusy} onClick={event => {
      onPrepareShuffle({ label: (topic === 'all' ? 'All curated topics' : topicLabels[topic]) + (bookId === 'all' ? '' : ` · ${rows[0].book.shortName}`),
        entries: rows.map(row => ({book: row.book, song: row.song, sourceSha256: row.seed[2]})) }, event.currentTarget);
    }}>Shuffle {shuffleCount === rows.length ? `these ${rows.length} settings` : `${shuffleCount} distinct settings`}…</button>}
    {shuffleBusy && <p className="topics-description">Stop the active shuffle to start another.</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <ul className="topics-results">{rows.slice(0,visibleCount).map(row=><li key={keyOf(row)}>
      <button className="topic-song" type="button" data-topic-entry={keyOf(row)} aria-busy={busy===keyOf(row)} aria-disabled={busy===keyOf(row)} onClick={()=>{if(busy!==keyOf(row))void open(row)}}>
        <small>{row.book.shortName} #{displayNumber(row)}</small>
        <strong>{row.song.title || `Song ${displayNumber(row)}`}</strong>
        {row.song.tune && <small>{row.song.tune}</small>}
        <span className="topic-tags">{row.seed[3].map(t=><span key={t}>{topicLabels[t]}</span>)}</span>
        <span className="topic-reason">{row.seed[4]}</span>
        {busy===keyOf(row)&&<small role="status">Verifying score…</small>}
      </button>
    </li>)}</ul>
    {rows.length > visibleCount && <button type="button" className="topic-more-button" onClick={()=>setVisibleCount(n=>n+50)}>Show {Math.min(50,rows.length-visibleCount)} more ({Math.min(visibleCount,rows.length)} of {rows.length})</button>}
    {!rows.length && <p className="topics-description">No curated settings match. Clear filters or browse the books directly.</p>}
  </section>;
}
