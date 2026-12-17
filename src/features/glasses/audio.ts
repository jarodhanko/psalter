import abcjs from 'abcjs';
import type { SongbookSong } from '../../domain/songbook';
import { initBuiltInBuffer, prepareAudioPlayback } from '../viewer/audioPlayback';
import { instruments } from '../viewer/instruments';
import { playbackMeasureOverride, playbackTempo, sourceTempoPolicy } from '../viewer/sourceTempoPolicy';

export async function primeGlassesAudio(song: SongbookSong, voice: number | null, context: AudioContext, onEnded: () => void, isCurrent: () => boolean) {
  const synth = new abcjs.synth.CreateSynth();
  const ids = song.voices.map(part => part.id);
  const audio = prepareAudioPlayback(song.abc, ids, voice === null ? ids.map((_, index) => index) : [voice], song.id, 0, song.sourceSha256);
  const tempo = playbackTempo(song);
  const measure = playbackMeasureOverride(audio.tune, tempo, sourceTempoPolicy(song));
  await initBuiltInBuffer(synth, context, audio.tune, measure, instruments.piano, undefined, {
    program: instruments.piano.program, qpm: tempo, chordsOff: true, voicesOff: audio.voicesOff,
    sequenceCallback: audio.withPedal('piano', measure, tempo), onEnded,
  });
  if (!isCurrent()) { synth.stop(); return undefined; }
  await synth.prime();
  if (!isCurrent()) { synth.stop(); return undefined; }
  const buffer = synth.getAudioBuffer();
  if (!buffer) throw new Error('No piano audio was rendered.');
  // Reuse the score engine's rendered PCM. Own the transport node so a
  // manual stop/pause cannot be mistaken for a natural verse completion.
  let node: AudioBufferSourceNode | undefined;
  let startedAt = 0;
  let offset = 0;
  const disconnect = () => {
    if (!node) return;
    node.onended = null;
    node.stop();
    node.disconnect();
    node = undefined;
  };
  const play = (from: number) => {
    disconnect();
    const current = context.createBufferSource();
    current.buffer = buffer;
    current.connect(context.destination);
    current.onended = () => {
      if (node !== current) return;
      current.disconnect();
      node = undefined;
      offset = 0;
      onEnded();
    };
    node = current;
    startedAt = context.currentTime - from;
    current.start(0, from);
  };
  return {
    start: () => { offset = 0; play(0); },
    pause: () => {
      if (!node) return;
      offset = Math.min(buffer.duration, Math.max(0, context.currentTime - startedAt));
      disconnect();
    },
    resume: () => play(offset),
    stop: () => { disconnect(); offset = 0; },
  };
}
