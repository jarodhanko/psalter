import type { SongbookSong } from '../../domain/songbook';
import type { ShuffleOutput, ShufflePlan, Upcoming } from './queue';
import { playbackTempo, playbackMeasureOverride, sourceTempoPolicy } from '../viewer/sourceTempoPolicy';
import type { OptionalBank } from '../viewer/optionalInstrumentBank';
import { instruments } from '../viewer/instruments';
import type { ShuffleStyle } from './river';
import { keepShuffleAsWritten, shuffleStyleNotice } from './stylePolicy';
import { continuousWave, inlineWave, pianoVerse, waveBudget, type Verse } from './pianoWave';

type Cue = { id: string; start: number; duration: number; arrangement: string };
type Recording = { source: string | Blob; cues: Cue[] };
type Render = (song: SongbookSong, signal: AbortSignal) => Promise<{ audio: AudioBuffer | undefined; arrangement: string } | undefined>;

// A slow future fetch must never hold the first playable song indefinitely.
async function lookAhead(peek: Upcoming, offset: number) {
  let timer: number | undefined;
  try {
    return await Promise.race([peek(offset), new Promise<undefined>(resolve => {
      timer = window.setTimeout(resolve, 1500);
    })]);
  } finally { clearTimeout(timer); }
}

// Give the browser several complete songs to play without any JS wakeups.
// Bound preparation to three songs, plus one look-ahead recording. A long
// song is never cut to meet the buffer target.
async function prepare(first: ShufflePlan, signal: AbortSignal, render: Render, peek?: Upcoming): Promise<Recording | undefined> {
  const cues: Cue[] = [], verses: Verse[] = [];
  let frames = 0;
  for (let i = 0; i < 3; i++) {
    try {
      const plan = i === 0 ? first : peek && await lookAhead(peek, i);
      if (!plan || signal.aborted) break;
      const { song, count, limitMs, key } = plan;
      const result = await render(song, signal);
      if (!result || signal.aborted) return;
      const verse = pianoVerse(result.audio, count, limitMs);
      if (frames && (verse.stride !== verses[0].stride || verse.sampleRate !== verses[0].sampleRate ||
        (frames + verse.frames) * verse.stride > waveBudget)) break;
      cues.push({ id: key ?? song.id, start: frames / verse.sampleRate, duration: verse.frames / verse.sampleRate, arrangement: result.arrangement });
      verses.push(verse);
      frames += verse.frames;
      if (frames * verse.stride >= waveBudget) break;
    } catch (error) {
      if (!cues.length) throw error;
      // An unavailable future score must not silence this one. Let the
      // normal queue handle its retry / skip when its turn arrives.
      break;
    }
  }
  if (!signal.aborted && cues.length) {
    const wave = continuousWave(verses);
    const source = await inlineWave(wave, signal) ?? wave;
    if (!signal.aborted) return { source, cues };
  }
}

type ShuffleMediaControls = { skip: () => void; stop: (reason?: string) => void };
export function createShuffleOutput(tempoOverride: number | undefined, notice: (message: string) => void = () => {},
  style: ShuffleStyle = 'written', controls?: ShuffleMediaControls, title = (song: SongbookSong, _key?: string) => `Psalter #${song.number}`): ShuffleOutput {
  const audioContext = new window.AudioContext();
  // Play rendered verses through the browser's native media pipeline.
  const media = new Audio();
  media.preload = 'auto';
  media.setAttribute('data-shuffle-media', '');
  document.body.append(media);
  const session = navigator.mediaSession;
  const binds: MediaSessionAction[] = [];
  const lifetime = new AbortController();
  let active: Recording | undefined;
  let blobUrl: string | undefined;
  // Android Chrome drops its notification if a paused element changes
  // sources. Keep the old source silent until the user explicitly resumes.
  let queuedTime: number | undefined;
  let pending: Promise<Recording | undefined> | undefined;
  let prefetch: (() => void) | undefined;
  let cue: Cue | undefined;
  let held = false;
  let report: ((paused: boolean) => void) | undefined;
  const release = (keepSession = false) => {
    active = cue = queuedTime = prefetch = undefined;
    if (keepSession) return;
    media.removeAttribute('src');
    media.load();
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = undefined;
  };
  const seek = (time: number) => {
    if (queuedTime !== undefined) queuedTime = time;
    else media.currentTime = time;
  };
  const position = () => {
    if (!cue || !session?.setPositionState) return;
    try {
      session.setPositionState({
        duration: cue.duration, playbackRate: media.playbackRate,
        position: Math.min(cue.duration, Math.max(0, (queuedTime ?? media.currentTime) - cue.start)),
      });
    } catch { /* optional OS seek bar */ }
  };
  const setHeld = (paused: boolean) => {
    held = paused;
    if (session) session.playbackState = paused ? 'paused' : 'playing';
    report?.(paused);
    position();
  };
  const play = () => {
    held = false;
    const current = active;
    if (!current) return;
    if (queuedTime !== undefined) {
      const { source } = current;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = undefined;
      if (typeof source === 'string') media.src = source;
      else media.src = blobUrl = URL.createObjectURL(source);
      if (queuedTime) media.currentTime = queuedTime;
      queuedTime = undefined;
    } else if (media.ended) return;
    void media.play().catch(error => {
      if (held || current !== active || lifetime.signal.aborted) return;
      if (error.name === 'AbortError' && media.paused) { setHeld(true); return; }
      controls?.stop(error.name === 'NotAllowedError'
        ? 'The browser blocked background audio. Open OldPsalter and tap Shuffle book again.'
        : 'The browser could not play Shuffle. Tap Shuffle book to try again.');
    });
    prefetch?.();
    prefetch = undefined;
  };
  const pause = () => { media.pause(); setHeld(true); };
  const onSeeking = () => {
    if (queuedTime === undefined && cue && media.currentTime < cue.start - .001) media.currentTime = cue.start;
  };
  const onPlaying = () => {
    if (queuedTime !== undefined) { media.pause(); return; }
    if (!media.paused && active) setHeld(false);
  };
  const onPause = () => { if (media.paused && !media.ended && active) setHeld(true); };
  const bind = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
    if (!session) return;
    try { session.setActionHandler(action, handler); binds.push(action); } catch { /* not exposed on this browser */ }
  };
  bind('play', play);
  bind('pause', pause);
  bind('nexttrack', () => controls?.skip());
  bind('stop', () => controls?.stop());
  bind('seekto', ({ seekTime }) => {
    if (cue && seekTime !== undefined) seek(cue.start + Math.max(0, Math.min(seekTime, cue.duration)));
  });
  media.addEventListener('playing', onPlaying);
  media.addEventListener('pause', onPause);
  media.addEventListener('seeking', onSeeking);
  media.addEventListener('seeked', position);
  let bank: OptionalBank | null | undefined;
  // Keep one verified bank in memory for the run. A failed fetch is not retried
  // for every verse or song; stopping and starting Shuffle retries it.
  const prepareBank = async (signal: AbortSignal) => {
    if (bank !== undefined) return bank;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal.aborted) cancel();
    signal.addEventListener('abort', cancel, { once: true });
    try {
      const { loadOptionalBank } = await import('../viewer/optionalInstrumentBank');
      const next = await loadOptionalBank('warmGrand', controller.signal, () => {});
      if (signal.aborted) return;
      return bank = next;
    } catch (error) {
      if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) return;
      notice('Warm Grand is unavailable. Using Compact Piano as written.');
      return bank = null;
    } finally {
      signal.removeEventListener('abort', cancel);
      controller.abort();
    }
  };
  async function render(song: SongbookSong, signal: AbortSignal) {
    const { abcjs, prepareAudioPlayback, initBuiltInBuffer } =
      await (await import('../viewer/ScoreViewer')).loadScoreAudio();
    if (signal.aborted) return;
    const ids = song.voices.map(voice => voice.id);
    const audio = prepareAudioPlayback(song.abc, ids, ids.map((_, i) => i), song.id, 0,
      song.sourceSha256);
    const timeline = audio.tune.setUpAudio({ chordsOff: true });
    if (!timeline.tracks.some(track => track.some(event => event.cmd === 'note' && event.volume > 0))) throw Error('No audible notes');
    const warm = await prepareBank(signal);
    if (signal.aborted) return;
    const keepWritten = keepShuffleAsWritten(song.id);
    const arrange = style !== 'written' && warm && !keepWritten ? (await import('./river')).arrangeShufflePiano : undefined;
    if (signal.aborted) return;
    const instrument = warm ? 'warmGrand' : 'piano';
    const config = instruments[instrument];
    const synth = new abcjs.synth.CreateSynth();
    const tempo = playbackTempo(song, tempoOverride);
    const measure = playbackMeasureOverride(audio.tune, tempo, sourceTempoPolicy(song), tempoOverride !== undefined);
    let arrangement = keepWritten && style !== 'written' && warm ? 'As written' : '';
    await initBuiltInBuffer(synth, audioContext, audio.tune, measure, config, warm?.samples, {
      program: config.program, qpm: tempo, chordsOff: song.id.startsWith('hymn-'), voicesOff: audio.voicesOff,
      sequenceCallback: arrange && style !== 'written' ? tracks => {
        audio.sequenceCallback(tracks);
        const measureMs = measure ?? audio.tune.millisecondsPerMeasure(tempo);
        arrangement = arrange(tracks, audio.tune, measureMs, style, tempo);
        return tracks;
      } : audio.withPedal(instrument, measure, tempo, 3),
    });
    if (signal.aborted) return;
    await synth.prime();
    if (signal.aborted) return;
    return { audio: synth.getAudioBuffer(), arrangement };
  }
  async function playAll(song: SongbookSong, signal: AbortSignal, started: (paused?: boolean) => void, count: number, limitMs?: number, peek?: Upcoming, key?: string) {
    if (signal.aborted) return;
    let fresh = false;
    const cueId = key ?? song.id;
    if (!active?.cues.some(c => c.id === cueId)) {
      release(held);
      let recording = await pending;
      if (signal.aborted) return;
      pending = undefined;
      // A user can skip while the next group is being rendered.
      if (recording?.cues[0].id !== cueId) recording = await prepare({ song, count, limitMs, key }, signal, render, peek);
      if (!recording || signal.aborted) return;
      active = recording;
      queuedTime = 0;
      fresh = true;
    }
    const group = active;
    const index = group.cues.findIndex(c => c.id === cueId);
    cue = group.cues[index];
    const next = group.cues[index + 1];
    // timeupdate reconciles the screen and media notification only. No
    // pause, restart or seek is needed at any in-recording song boundary.
    let finish!: () => void;
    const ended = new Promise<void>(resolve => { finish = resolve; });
    const advanced = () => queuedTime === undefined && (media.ended || (next && media.currentTime >= next.start));
    const sync = () => { if (advanced()) finish(); };
    const cancel = () => {
      if (next && (queuedTime !== undefined || (media.readyState && !media.ended))) {
        seek(Math.max(queuedTime ?? media.currentTime, next.start));
      } else release(held);
      finish();
    };
    let failed = false;
    const fail = () => { failed = true; finish(); };
    signal.addEventListener('abort', cancel, { once: true });
    media.addEventListener('timeupdate', sync);
    media.addEventListener('ended', finish);
    media.addEventListener('error', fail);
    document.addEventListener('visibilitychange', sync);
    try {
      if (advanced()) return;
      if (session && typeof MediaMetadata !== 'undefined') {
        session.metadata = new MediaMetadata({ title: title(song, key), artist: 'OldPsalter', album: 'Book Shuffle' });
      }
      if (cue.arrangement && style !== 'written') notice(shuffleStyleNotice(cue.arrangement, style));
      report = started;
      if (fresh && peek) {
        const offset = group.cues.length;
        const life = lifetime.signal;
        // While stopped on a queued group the old paused media still occupies
        // memory. Don't allocate a third recording until the source changes.
        prefetch = () => {
          pending = lookAhead(peek, offset).then(first => first && !life.aborted
            ? prepare(first, life, render, n => peek(offset + n)) : undefined).catch(() => undefined);
        };
      }
      if (fresh && !held) play();
      else { started(held); position(); }
      await ended;
      if (failed && !signal.aborted) { release(); throw Error('Unable to play the piano recording.'); }
    } finally {
      report = undefined;
      signal.removeEventListener('abort', cancel);
      media.removeEventListener('timeupdate', sync);
      media.removeEventListener('ended', finish);
      media.removeEventListener('error', fail);
      document.removeEventListener('visibilitychange', sync);
    }
  }
  return {
    unlock: () => audioContext.resume(),
    togglePause: () => held ? play() : pause(),
    playAll,
    play: (song, signal, started) => playAll(song, signal, started, 1),
    close: () => {
      lifetime.abort();
      media.removeEventListener('playing', onPlaying);
      media.removeEventListener('pause', onPause);
      media.removeEventListener('seeking', onSeeking);
      media.removeEventListener('seeked', position);
      release();
      media.remove();
      pending = undefined;
      if (session) {
        for (const action of binds) session.setActionHandler(action, null);
        try { session.setPositionState?.(); } catch { /* optional OS seek bar */ }
        session.metadata = null;
        session.playbackState = 'none';
      }
      void audioContext.close().catch(() => undefined);
    },
  };
}
