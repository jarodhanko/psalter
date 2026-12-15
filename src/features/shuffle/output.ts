import type { ShuffleOutput } from './queue';
import { playbackMeasureOverride, sourceTempoPolicy } from '../viewer/sourceTempoPolicy';
import type { OptionalBank } from '../viewer/optionalInstrumentBank';
import { instruments } from '../viewer/instruments';
import type { ShuffleStyle } from './river';

type ShuffleMediaControls = { skip: () => void; stop: (reason?: string) => void };
export function createShuffleOutput(tempo: number, notice: (message: string) => void = () => {},
  style: ShuffleStyle = 'written', controls?: ShuffleMediaControls): ShuffleOutput {
  const audioContext = new window.AudioContext();
  // Local experiment: play the rendered verse through Android's native media pipeline.
  const media = new Audio();
  media.preload = 'auto';
  media.setAttribute('data-shuffle-media', '');
  document.body.append(media);
  const session = navigator.mediaSession;
  const binds: MediaSessionAction[] = [];
  const playing = () => { if (session) session.playbackState = 'playing'; };
  const paused = () => { if (session) session.playbackState = 'paused'; };
  const bind = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
    if (!session) return;
    try { session.setActionHandler(action, handler); binds.push(action); } catch { /* not exposed on this browser */ }
  };
  bind('play', () => { if (media.getAttribute('src')) void media.play().catch(() => undefined); });
  bind('pause', () => media.pause());
  bind('nexttrack', () => controls?.skip());
  bind('stop', () => controls?.stop());
  media.addEventListener('play', playing);
  media.addEventListener('pause', paused);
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
  return {
    unlock: () => audioContext.resume(),
    close: () => {
      media.pause();
      media.removeAttribute('src');
      media.load();
      media.remove();
      media.removeEventListener('play', playing);
      media.removeEventListener('pause', paused);
      if (session) {
        for (const action of binds) session.setActionHandler(action, null);
        session.metadata = null;
        session.playbackState = 'none';
      }
      void audioContext.close().catch(() => undefined);
    },
    async play(song, signal, started, canStart) {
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
      // The shared Old 100th doxology edition works better without Shuffle embellishment.
      const keepWritten = song.id === 'hymn-oh_praise-god-from-whom-all-blessings-flow-old-100th';
      const arrange = style !== 'written' && warm && !keepWritten ? (await import('./river')).arrangeShufflePiano : undefined;
      if (signal.aborted) return;
      const instrument = warm ? 'warmGrand' : 'piano';
      const config = instruments[instrument];
      const synth = new abcjs.synth.CreateSynth();
      let done = false;
      let complete: () => void = () => {};
      const finish = () => { if (!done) { done = true; complete(); } };
      const cancel = () => { media.pause(); finish(); synth.stop(); };
      let url: string | undefined;
      let fail: (() => void) | undefined;
      const ended = new Promise<void>(resolve => { complete = resolve; });
      signal.addEventListener('abort', cancel, { once: true });
      try {
        const measure = playbackMeasureOverride(audio.tune, tempo, sourceTempoPolicy(song));
        let arrangement = keepWritten && style !== 'written' && warm ? 'As written' : '';
        await initBuiltInBuffer(synth, audioContext, audio.tune, measure, config, warm?.samples, {
          program: config.program, qpm: tempo, chordsOff: song.id.startsWith('hymn-'), voicesOff: audio.voicesOff,
          onEnded: finish, sequenceCallback: arrange && style !== 'written' ? tracks => {
            audio.sequenceCallback(tracks);
            const measureMs = measure ?? audio.tune.millisecondsPerMeasure(tempo);
            arrangement = arrange(tracks, audio.tune, measureMs, style, tempo);
            return tracks;
          } : audio.withPedal(instrument, measure, tempo, 3),
        });
        if (signal.aborted) return;
        await synth.prime();
        if (signal.aborted) return;
        if (canStart && !canStart()) return false;
        url = synth.download();
        let mediaError = false;
        fail = () => { mediaError = true; finish(); };
        media.addEventListener('error', fail, { once: true });
        media.addEventListener('ended', finish, { once: true });
        media.src = url;
        if (session && typeof MediaMetadata !== 'undefined') {
          session.metadata = new MediaMetadata({ title: `Psalter #${song.number}`, artist: 'OldPsalter', album: 'Book Shuffle' });
        }
        try { await media.play(); }
        catch (error) {
          if (signal.aborted) return;
          if (error instanceof DOMException && error.name === 'NotAllowedError' && controls) {
            controls.stop('The browser blocked background audio. Open OldPsalter and tap Shuffle book again.');
            return;
          }
          throw error;
        }
        if (signal.aborted) return;
        if (arrangement) {
          const selected = style === 'river' ? 'River' : 'Chordal';
          notice(arrangement === selected ? selected : `${arrangement} (instead of ${selected})`);
        }
        started();
        await ended;
        if (mediaError && !signal.aborted) throw Error('Background media could not play this score.');
      } finally {
        signal.removeEventListener('abort', cancel);
        media.removeEventListener('ended', finish);
        if (fail) media.removeEventListener('error', fail);
        media.pause();
        media.removeAttribute('src');
        media.load();
        if (url) URL.revokeObjectURL(url);
        synth.stop();
      }
    },
  };
}
