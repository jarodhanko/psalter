import type { ShuffleOutput } from './queue';
import { playbackTempo, playbackMeasureOverride, sourceTempoPolicy } from '../viewer/sourceTempoPolicy';
import { selectedMidiOutput } from '../viewer/midiSelection';

import type { ShuffleStyle } from './river';
import { keepShuffleAsWritten, shuffleStyleNotice } from './stylePolicy';

export function createMidiShuffleOutput(interrupt: (message: string) => void, tempoOverride: number | undefined,
  style: ShuffleStyle = 'written', notice: (message: string) => void = () => {}): ShuffleOutput {
  let port: MIDIOutput | undefined;
  let closed = false;
  const disconnect = () => interrupt('Shuffle stopped. Reconnect your keyboard in Score settings.');
  const changed = () => {
    if (port?.state === 'disconnected' || port?.connection === 'closed') disconnect();
  };
  const background = () => interrupt('MIDI Shuffle stopped. Keep OldPsalter visible and the screen on.');
  const hide = () => { if (document.hidden) background(); };
  return {
    unlockMessage: 'Connect and choose a MIDI keyboard in Score settings, then try again.',
    async unlock() {
      if (closed) return;
      port = selectedMidiOutput();
      if (port?.state !== 'connected') throw Error('No selected MIDI keyboard');
      port.addEventListener('statechange', changed);
      window.addEventListener('pagehide', background);
      document.addEventListener('visibilitychange', hide);
      await port.open();
    },
    async play() { throw Error('MIDI shuffle requires the full verse count'); },
    async playAll(song, signal, started, count, limitMs) {
      if (port?.state !== 'connected') { disconnect(); return; }
      const [{ prepareMidiPlayback }, { loadScoreAudio }] = await Promise.all([
        import('../viewer/midiPlayback'), import('../viewer/ScoreViewer'),
      ]);
      const [{ prepareAudioPlayback }, arranger] = await Promise.all([
        loadScoreAudio(),
        style !== 'written' && !keepShuffleAsWritten(song.id) ? import('./river') : undefined,
      ]);
      if (signal.aborted) return;
      if (port.state !== 'connected') { disconnect(); return; }
      const ids = song.voices.map(voice => voice.id);
      const audio = prepareAudioPlayback(song.abc, ids, ids.map((_, i) => i), song.id, 0,
        song.sourceSha256);
      const tempo = playbackTempo(song, tempoOverride);
      const measure = playbackMeasureOverride(audio.tune, tempo, sourceTempoPolicy(song), tempoOverride !== undefined);
      let actual = 'As written';
      await new Promise<void>((resolve, reject) => {
        const player = prepareMidiPlayback(port!, audio, { qpm: tempo, chordsOff: song.id.startsWith('hymn-'), voicesOff: audio.voicesOff },
          measure, finish, disconnect, { count, limitMs, gapSeconds: 0, noteVelocityScale: 0.85, onRepeat() {} },
          arranger && style !== 'written' ? (tracks, measureMs) => {
            const writtenTrackCount = tracks.length;
            actual = arranger.arrangeShuffleNotes(tracks, audio.tune, measureMs, style, tempo);
            // Chordal needs more lift because it leaves the written parts at full strength.
            const fillVelocityScale = actual === 'Chordal' ? 1.30 : 1.12;
            for (const track of tracks.slice(writtenTrackCount)) for (const note of track) {
              note.volume = Math.min(127, Math.round(note.volume * fillVelocityScale));
            }
          } : undefined);
        function finish() { signal.removeEventListener('abort', cancel); resolve(); }
        function cancel() { player.stop(); finish(); }
        signal.addEventListener('abort', cancel, { once: true });
        if (signal.aborted) { cancel(); return; }
        try {
          player.start();
          if (style !== 'written') notice(shuffleStyleNotice(actual, style));
          started();
        }
        catch (error) {
          player.stop();
          signal.removeEventListener('abort', cancel);
          if (error instanceof DOMException || port!.state !== 'connected') disconnect();
          reject(error);
        }
      });
    },
    close() {
      closed = true;
      port?.removeEventListener('statechange', changed);
      window.removeEventListener('pagehide', background);
      document.removeEventListener('visibilitychange', hide);
      // The selected port belongs to Score settings, not this session.
    },
  };
}
