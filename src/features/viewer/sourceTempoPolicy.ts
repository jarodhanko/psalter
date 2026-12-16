import { getSourceTimingWitness } from '../../data/timingWitnesses';
import type { SongbookSong } from '../../domain/songbook';
import { WAYFARING_SATB_SOURCE_SHA256 } from '../pwa/sourceEditionVoiceSelection';

/** Use the same transport timing in manual Play and Book Shuffle. */
export function playbackMeasureOverride(
  tune: { millisecondsPerMeasure(bpm: number): number },
  tempo: number,
  policy?: ReturnType<typeof sourceTempoPolicy>,
) {
  return policy ? tune.millisecondsPerMeasure(tempo * policy.engineBeatsPerControlBeat) : undefined;
}

const quarterNoteTempo = {
  abcBeatLength: 1 / 4,
  engineBeatsPerControlBeat: 1 / 2,
  label: 'quarter-note BPM',
  accessibleUnit: 'quarter-note beats per minute',
} as const;

/** The sourced 2/2 Wayfaring replacement keeps the old control's quarter-note
 * pace. Require both its edition hash and the admitted complete source bytes;
 * an unknown, changed or unready source retains ordinary natural-beat behavior.
 * This edition has no interior tempo changes. No saved tempo is rewritten. */
export function sourceTempoPolicy(
  song: Pick<SongbookSong, 'id' | 'abc' | 'sourceSha256' | 'sourceTimingContext'>,
) {
  if (song.id !== 'hymn-aperio-wayfaring-stranger' || song.sourceSha256 !== WAYFARING_SATB_SOURCE_SHA256) return undefined;
  const witness = getSourceTimingWitness(song.sourceTimingContext, song.id);
  return witness?.source === song.abc ? quarterNoteTempo : undefined;
}

// Absence alone means automatic. Old history, update snapshots, service
// lists and shared links with an explicit 100 are still fixed at 100.
export function playbackTempo(song: Pick<SongbookSong, 'defaultTempo'>, override?: number) {
  return override ?? song.defaultTempo ?? 100;
}
