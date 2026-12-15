import type { ShuffleOutput } from './queue';

export function createShuffleOutput(): ShuffleOutput {
  const audioContext = new window.AudioContext();
  const soundFontUrl = `${import.meta.env.BASE_URL}soundfonts/FluidR3_GM/`;
  return {
    unlock: () => audioContext.resume(),
    close: () => { void audioContext.close().catch(() => undefined); },
    async play(song, signal, started, canStart) {
      const { abcjs, prepareAudioPlayback, selectSoundFontCache } =
        await (await import('../viewer/ScoreViewer')).loadScoreAudio();
      if (signal.aborted) return;
      const ids = song.voices.map(voice => voice.id);
      const audio = prepareAudioPlayback(song.abc, ids, ids.map((_, i) => i), song.id, 0,
        song.sourceSha256);
      const timeline = audio.tune.setUpAudio({ chordsOff: true });
      if (!timeline.tracks.some(track => track.some(event => event.cmd === 'note' && event.volume > 0))) throw Error('No audible notes');
      const synth = new abcjs.synth.CreateSynth();
      let done = false;
      let complete: () => void = () => {};
      const finish = () => { if (!done) { done = true; complete(); } };
      const cancel = () => { finish(); synth.stop(); };
      const ended = new Promise<void>(resolve => { complete = resolve; });
      signal.addEventListener('abort', cancel, { once: true });
      try {
        const tempo = audio.tune.getBpm();
        selectSoundFontCache(soundFontUrl);
        await synth.init({
          audioContext, visualObj: audio.tune,
          options: { program: 0, chordsOff: song.id.startsWith('hymn-'), voicesOff: audio.voicesOff,
            soundFontUrl, soundFontVolumeMultiplier: 3, onEnded: finish,
            sequenceCallback: audio.withPedal('piano', undefined, tempo) },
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
