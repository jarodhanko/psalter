import type { ShuffleOutput } from './queue';
import { playbackMeasureOverride, sourceTempoPolicy } from '../viewer/sourceTempoPolicy';
import type { OptionalBank } from '../viewer/optionalInstrumentBank';
import { instruments } from '../viewer/instruments';
import type { ShuffleStyle } from './river';

export function createShuffleOutput(tempo: number, notice: (message: string) => void = () => {}, style: ShuffleStyle = 'written'): ShuffleOutput {
  const audioContext = new window.AudioContext();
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
      notice('Warm Grand is unavailable. Shuffle will use Compact Piano for this session.');
      return bank = null;
    } finally {
      signal.removeEventListener('abort', cancel);
      controller.abort();
    }
  };
  return {
    unlock: () => audioContext.resume(),
    close: () => { void audioContext.close().catch(() => undefined); },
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
      const arrange = style !== 'written' && warm ? (await import('./river')).arrangeShufflePiano : undefined;
      if (signal.aborted) return;
      const instrument = warm ? 'warmGrand' : 'piano';
      const config = instruments[instrument];
      const synth = new abcjs.synth.CreateSynth();
      let done = false;
      let complete: () => void = () => {};
      const finish = () => { if (!done) { done = true; complete(); } };
      const cancel = () => { finish(); synth.stop(); };
      const ended = new Promise<void>(resolve => { complete = resolve; });
      signal.addEventListener('abort', cancel, { once: true });
      try {
        const measure = playbackMeasureOverride(audio.tune, tempo, sourceTempoPolicy(song));
        await initBuiltInBuffer(synth, audioContext, audio.tune, measure, config, warm?.samples, {
          program: config.program, qpm: tempo, chordsOff: song.id.startsWith('hymn-'), voicesOff: audio.voicesOff,
          onEnded: finish, sequenceCallback: arrange && style !== 'written' ? tracks => {
            audio.sequenceCallback(tracks);
            const measureMs = measure ?? audio.tune.millisecondsPerMeasure(tempo);
            arrange(tracks, audio.tune, style, measureMs);
            return tracks;
          } : audio.withPedal(instrument, measure, tempo, 3),
        });
        if (signal.aborted) return;
        await synth.prime();
        if (signal.aborted) return;
        if (canStart && !canStart()) return false;
        synth.start();
        started();
        await ended;
      } finally {
        signal.removeEventListener('abort', cancel);
        synth.stop();
      }
    },
  };
}

