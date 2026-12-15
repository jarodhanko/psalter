import { useLayoutEffect, useMemo, useState } from 'react';
import { revisedSettingNumber } from '../../domain/revisedPsalterIdentity';
import { createPortal } from 'react-dom';
import type { SongbookPackage } from '../../domain/songbookPackage';
import { getUpdateBusyReason, setUpdateBusy, subscribeUpdateBusy } from '../pwa/updateSession';
import { createBookShuffle, emptyShuffle, playableDeck, type ShuffleVerses } from './queue';
import { createShuffleOutput } from './output';
import { createMidiShuffleOutput } from './midiOutput';
import './bookShuffle.css';

const manualPlayback = () => getUpdateBusyReason() === 'Stop playback before updating.';

export function BookShuffle({ book, tempo }: { book: SongbookPackage; tempo: number }) {
  const [verses, setVerses] = useState<ShuffleVerses>('all');
  const [midi, setMidi] = useState(false);
  const [status, setStatus] = useState(emptyShuffle);
  const [manualBusy, setManualBusy] = useState(manualPlayback);
  const [soundNotice, setSoundNotice] = useState('');
  const [runner] = useState(() => createBookShuffle(() => { throw Error('Select shuffle playback output'); }, setStatus));
  const available = useMemo(() => playableDeck(book, () => 0).length, [book]);
  const busy = status.phase === 'loading' || status.phase === 'playing';
  useLayoutEffect(() => {
    const update = () => {
      const manual = manualPlayback();
      setManualBusy(manual);
      if (manual) runner.stop('Shuffle stopped for song playback.');
    };
    update();
    return subscribeUpdateBusy(update);
  }, [runner]);
  useLayoutEffect(() => {
    setUpdateBusy('shuffle', busy);
    return () => setUpdateBusy('shuffle', false);
  }, [busy]);
  useLayoutEffect(() => () => runner.stop('Shuffle stopped when the book changed.'), [book, runner]);
  const controls = <div className="shuffle-controls">
    <button type="button" onClick={() => runner.skip()} disabled={!status.position}>Skip song</button>
    <button type="button" onClick={() => runner.stop()}>Stop shuffle</button>
  </div>;
  const line = status.song ? `${status.phase === 'loading' ? 'Loading' : 'Playing'} ${status.position} of ${status.total}: ${book.shortName} #${revisedSettingNumber(book.id, status.song.id, status.song.number)}` : 'Preparing book shuffle.';
  const history = status.phase === 'done' && status.total
    ? `${status.message} ${status.played} played${status.skipped ? `, ${status.skipped} skipped` : ''}.` : status.message;
  return <>
    <section className="book-shuffle" aria-label="Book shuffle">
      <h3>Shuffle this book</h3>
      <p>Play the tunes in {book.shortName} once each, in random order{midi ? '.' : ', using Warm Grand with Strong sustain.'}</p>
      <label>Playback output <select aria-label="Shuffle playback output" value={midi ? 'midi' : 'piano'} disabled={busy} onChange={e => setMidi(e.currentTarget.value === 'midi')}>
        <option value="piano">Built-in piano</option><option value="midi">MIDI keyboard</option>
      </select></label>
      <p>Uses Playback tempo from Score settings when shuffle starts.</p>
      {midi && <p>Uses the keyboard, tone, and sustain you choose in Score settings.</p>}
      <label>Verses per song <select value={verses} disabled={busy} onChange={e => setVerses(e.currentTarget.value === 'all' ? 'all' : e.currentTarget.value === '2' ? 2 : 1)}>
        <option value="all">All verses (3 min)</option><option value="1">1 verse</option><option value="2">2 verses</option>
      </select></label>
      {verses === 'all' && <p>Finishes the verse already playing before moving on.</p>}
      {busy ? controls : <button type="button" disabled={!available || manualBusy}
        onClick={() => {
          setSoundNotice('');
          runner.start(book, verses, () => midi ? createMidiShuffleOutput(runner.stop, tempo) : createShuffleOutput(tempo, setSoundNotice));
        }}>Shuffle book</button>}
      {soundNotice && !midi && <p role="status">{soundNotice}</p>}
      <p role="status">{busy ? line : manualBusy ? 'Stop song playback before starting shuffle.' : history || (!available ? 'No playable songs in this book.' : '')}</p>
    </section>
    {busy && createPortal(<aside className="book-shuffle-bar" aria-label="Shuffle now playing">
      <p role="status">{line}</p>{soundNotice && !midi && <p>{soundNotice}</p>}{controls}
    </aside>, document.body)}
  </>;
}
