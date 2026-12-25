import { useImperativeHandle, type Ref, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { revisedSettingNumber } from '../../domain/revisedPsalterIdentity';
import { createPortal } from 'react-dom';
import type { SongbookPackage } from '../../domain/songbookPackage';
import { isUpdateBusy, setUpdateBusy, subscribeUpdateBusy } from '../pwa/updateSession';
import { createBookShuffle, emptyShuffle, playableDeck, topicDeck, type ShuffleVerses } from './queue';
import { createShuffleOutput } from './output';
import { createMidiShuffleOutput } from './midiOutput';
import type { ShuffleStyle } from './river';
import type { TopicShuffleScope } from '../topics/topicSource';
import { topicSourceKey } from '../topics/topicSource';
import './bookShuffle.css';

const manualPlayback = () => isUpdateBusy('playback');

export interface ShuffleNavigation {
  stopShuffle: Ref<() => void>;
  onShuffle: (song: SongbookPackage['songs'][number], book: SongbookPackage) => void;
}

export function BookShuffle({ book, tempo, stopShuffle, onShuffle, topic, clearTopic }: ShuffleNavigation & { book: SongbookPackage; tempo?: number; topic?: TopicShuffleScope; clearTopic?: () => void }) {
  const [verses, setVerses] = useState<ShuffleVerses>(5);
  const [minutes, setMinutes] = useState(3);
  const [midi, setMidi] = useState(false);
  const [keepAwake,setKeepAwake]=useState(()=>{try{return localStorage.getItem('psalter.midiShuffleAwake')==='true'}catch{return false}});
  const [wakeMessage,setWakeMessage]=useState('');
  const [style, setStyle] = useState<ShuffleStyle>('written');
  const [status, setStatus] = useState(emptyShuffle);
  const [manualBusy, setManualBusy] = useState(manualPlayback);
  const [soundNotice, setSoundNotice] = useState('');
  const [runner] = useState(() => createBookShuffle(() => { throw Error('Missing output'); }, setStatus));
  const activeTopic = useRef(false);
  const lastBook = useRef(book);
  useImperativeHandle(stopShuffle, () => runner.stop, [runner]);
  // A track keeps the same catalog entry across verses. Don't jump back to
  // the heading on a repeat, or follow a canceled/failed load.
  useLayoutEffect(() => {
    if (status.phase === 'playing' && status.song && runner.running) onShuffle(status.song, status.book ?? book);
  }, [status.phase, status.song, status.book]);
  const available = useMemo(() => topic ? topicDeck(topic.entries, () => 0).length : playableDeck(book, () => 0).length, [book,topic]);
  const busy = status.phase === 'loading' || status.phase === 'playing';
  useLayoutEffect(() => {
    const update = () => {
      const manual = manualPlayback();
      setManualBusy(manual);
      if (manual) runner.stop('Song playback started.');
    };
    update();
    return subscribeUpdateBusy(update);
  }, [runner]);
  useLayoutEffect(() => {
    setUpdateBusy('shuffle', busy);
    return () => setUpdateBusy('shuffle', false);
  }, [busy]);
  // Explicit foreground-only fallback for browser hardware MIDI. This does
  // not defeat visibility/pagehide guards or ask the OS to run in background.
  const wakeSupported=window.isSecureContext&&!!navigator.wakeLock?.request;
  useLayoutEffect(()=>{
    if(!busy||!midi||!keepAwake||!wakeSupported||document.visibilityState!=='visible')return;
    let disposed=false,lock:WakeLockSentinel|undefined;
    const release=(s:WakeLockSentinel)=>{try{if(!s.released)void s.release().catch(()=>{})}catch{/* Already unavailable. */}};
    const leave=()=>{if(document.visibilityState!=='visible'){disposed=true;if(lock)release(lock)}};
    document.addEventListener('visibilitychange',leave);
    setWakeMessage('Requesting screen wake lock.');
    void(async()=>{try{const acquired=await navigator.wakeLock.request('screen');
      if(disposed||document.visibilityState!=='visible'){release(acquired);return;}
      lock=acquired;setWakeMessage('Screen stays awake while visible.');
      acquired.addEventListener('release',()=>{if(!disposed)setWakeMessage('Screen wake lock ended. Keep the screen on manually.');},{once:true});
    }catch{if(!disposed)setWakeMessage('Screen wake lock unavailable. Keep the screen on manually.');}})();
    return()=>{disposed=true;document.removeEventListener('visibilitychange',leave);if(lock)release(lock)};
  },[busy,midi,keepAwake,wakeSupported]);
  useLayoutEffect(() => () => runner.stop('Shuffle closed.'), [runner]);
  useLayoutEffect(() => { if (lastBook.current !== book) { lastBook.current = book; if (!activeTopic.current) runner.stop('Book changed.'); } }, [book,runner]);
  const notice = soundNotice && status.phase === 'playing' && <p role="status">{soundNotice}</p>;
  const controls = <div className="shuffle-controls">
    {!midi && status.phase === 'playing' && <button type="button" onClick={runner.togglePause}>{status.paused ? 'Resume' : 'Pause'}</button>}
    <button type="button" onClick={runner.skip} disabled={!status.position}>Skip song</button>
    <button type="button" onClick={() => runner.stop()}>Stop shuffle</button>
  </div>;
  const sourceLabel = (song: SongbookPackage['songs'][number], origin: SongbookPackage) => `${origin.shortName} #${revisedSettingNumber(origin.id, song.id, song.number)}`;
  const songLabel = (song: SongbookPackage['songs'][number], key?: string) => sourceLabel(song, topic?.entries.find(entry => topicSourceKey(entry) === key)?.book ?? book);
  const line = status.song ? `${status.phase === 'loading' ? 'Loading' : status.paused ? 'Paused' : 'Playing'} ${status.position} of ${status.total}: ${sourceLabel(status.song, status.book ?? book)}` : 'Preparing book shuffle.';
  const history = status.phase === 'done' && status.total
    ? `${status.message} ${status.played} played${status.skipped ? `, ${status.skipped} skipped` : ''}.` : status.message;
  return <>
    <section className="book-shuffle" aria-label="Book shuffle">
      <h3>{topic ? 'Shuffle topics' : 'Shuffle this book'}</h3>
      {topic && <p><strong>{topic.label}</strong> · {available} settings. <button type="button" className="text-button" disabled={busy} onClick={clearTopic}>Use current book instead</button></p>}
      <p>{topic ? 'Each selected setting plays once in random order across its original books.' : 'Each number plays once in random order.'}{!midi && ' Warm Grand, Strong sustain.'}</p>
      <label>Playback output <select aria-label="Shuffle playback output" value={midi ? 'midi' : 'piano'} disabled={busy} onChange={e => setMidi(e.currentTarget.value === 'midi')}>
        <option value="piano">Built-in piano</option><option value="midi">MIDI keyboard</option>
      </select></label>
      {midi&&<div className="shuffle-wake">
        <p>MIDI Shuffle needs this app visible and the screen unlocked. Locking or closing the screen stops MIDI playback.</p>
        {wakeSupported&&<label><input type="checkbox" checked={keepAwake} disabled={busy} onChange={e=>{const awake=e.currentTarget.checked;setKeepAwake(awake);try{localStorage.setItem('psalter.midiShuffleAwake',String(awake))}catch{/* This session still works. */}}} /> Keep screen awake while shuffling</label>}
        {keepAwake&&busy&&wakeSupported&&<p role="status">{wakeMessage}</p>}
      </div>}
      <label>Piano style <select value={style} disabled={busy}
        onChange={e => setStyle(e.currentTarget.value as ShuffleStyle)}>
        <option value="written">As written</option>
        <option value="river">River</option>
        <option value="chordal">Chordal</option>
      </select></label>
      {style === 'river' && <p>Flowing broken chords. Falls back to Chordal, then As written.</p>}
      {style === 'chordal' && <p>Low bass and gentle chord tones between notes. Unsupported scores play as written.</p>}
      <p>{tempo === undefined ? 'Uses each song’s tempo.' : `Uses your fixed tempo of ${tempo} BPM.`}{midi && ' Uses the keyboard, tone and sustain selected at start.'}</p>
      <label>Verse limit <select value={verses} disabled={busy} onChange={e => setVerses(e.currentTarget.value === 'all' ? 'all' : Number(e.currentTarget.value))}>
        {[1, 2, 3, 4, 5, 6, 8, 10].map(n => <option key={n} value={n}>{n} {n === 1 ? 'verse' : 'verses'}</option>)}
        <option value="all">All verses</option>
      </select></label>
      <label>Time limit <select value={minutes} disabled={busy} onChange={e => setMinutes(Number(e.currentTarget.value))}>
        {[1, 2, 3, 5, 10].map(n => <option key={n} value={n}>{n} min</option>)}
        <option value={0}>No time limit</option>
      </select></label>
      {minutes > 0 && <p>Finishes the verse already playing when time is up.</p>}
      {busy ? controls : <button type="button" disabled={!available || manualBusy}
        onClick={() => {
          setSoundNotice('');
          activeTopic.current = !!topic;
          runner.start(book, verses, () => midi
            ? createMidiShuffleOutput(runner.stop, tempo, style, setSoundNotice)
            : createShuffleOutput(tempo, setSoundNotice, style, runner, songLabel), minutes ? minutes * 60_000 : null, topic?.entries);
        }}>{topic ? 'Shuffle these settings' : 'Shuffle book'}</button>}
      {notice}
      <p role="status">{busy ? line : manualBusy ? 'Stop playback to shuffle.' : history || (!available ? topic ? 'No playable settings in these topics.' : 'No playable songs in this book.' : '')}</p>
    </section>
    {busy && createPortal(<aside className="book-shuffle-bar" data-interface-theme="hymnal" aria-label="Shuffle now playing">
      <p role="status">{line}</p>{notice}{controls}
    </aside>, document.body)}
  </>;
}
