import { getSourceTimingWitness } from '../../data/timingWitnesses';
import type { SongbookSong } from '../../domain/songbook';
import { WAYFARING_SATB_SOURCE_SHA256 } from '../pwa/sourceEditionVoiceSelection';

/** Use the same transport timing in manual Play and Book Shuffle. */
export function playbackMeasureOverride(
  tune: { millisecondsPerMeasure(bpm: number): number },
  tempo: number,
  policy?: ReturnType<typeof sourceTempoPolicy>,
  manual = false,
) {
  if (!policy) return undefined;
  if ('authoredOpeningQuarterTempo' in policy) {
    // ABCJS already stretches note coordinates by requested / written when
    // the tune has an opening [Q:]. Keep that coordinate system (including
    // Follow/seek), but compensate the transport clock for an explicit tempo.
    return manual ? tune.millisecondsPerMeasure(tempo) * policy.authoredOpeningQuarterTempo / tempo : undefined;
  }
  return tune.millisecondsPerMeasure(tempo * policy.engineBeatsPerControlBeat);
}

const quarterNoteTempo = {
  abcBeatLength: 1 / 4,
  engineBeatsPerControlBeat: 1 / 2,
  label: 'quarter-note BPM',
  accessibleUnit: 'quarter-note beats per minute',
} as const;

const finlandiaOpeningTempo = {
  abcBeatLength: 1 / 4,
  engineBeatsPerControlBeat: 1,
  label: 'BPM',
  accessibleUnit: 'beats per minute',
  authoredOpeningQuarterTempo: 100,
} as const;

// The exact Open Hymnal edition has one opening quarter-note tempo and no
// later tempo marks. Other editions or edited sources retain their clocks.
const finlandiaSource = (abc: string) => {
  if (abc.length !== 4377) return false;
  let hash = 14695981039346656037n;
  for (let i = 0; i < abc.length; i++) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(abc.charCodeAt(i))) * 1099511628211n);
  }
  return hash === 0xb4d0ed77efe31e4cn;
};

/** The sourced 2/2 Wayfaring replacement keeps the old control's quarter-note
 * pace. Require both its edition hash and the admitted complete source bytes;
 * an unknown, changed or unready source retains ordinary natural-beat behavior.
 * This edition has no interior tempo changes. No saved tempo is rewritten. */
export function sourceTempoPolicy(
  song: Pick<SongbookSong, 'id' | 'abc' | 'sourceSha256' | 'sourceTimingContext'>,
) {
  if (song.id === 'hymn-oh_be-still-my-soul-finlandia' &&
      song.sourceSha256 === 'b519a1af7693af77cf5a1fef61f1f2661583335433ab9fcac5d7ea8ac0fc5dbe' && finlandiaSource(song.abc)) {
    return finlandiaOpeningTempo;
  }
  if (song.id !== 'hymn-aperio-wayfaring-stranger' || song.sourceSha256 !== WAYFARING_SATB_SOURCE_SHA256) return undefined;
  const witness = getSourceTimingWitness(song.sourceTimingContext, song.id);
  return witness?.source === song.abc ? quarterNoteTempo : undefined;
}

// Absence alone means automatic. Old history, update snapshots, service
// lists and shared links with an explicit 100 are still fixed at 100.
export function playbackTempo(song: Pick<SongbookSong, 'defaultTempo'>, override?: number) {
  return override ?? song.defaultTempo ?? 100;
}
