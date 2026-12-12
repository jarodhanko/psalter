import type abcjs from 'abcjs';
import type { SustainLevel } from './pianoSustain';

type Note = abcjs.NoteMapTrackItem;

// A shallow damper pedal for four-part singing: keep the attack and written
// note intact, but carry its resonance until the next harmony. It is not reverb.
const tailSeconds = [0, .16, .32, .52];

export function sustainPiano(tracks: abcjs.NoteMapTrack[], tune: abcjs.TuneObject, level: SustainLevel, measureMs: number) {
  const maxTail = tailSeconds[level];
  if (!maxTail) return;
  const meter = tune.getMeterFraction();
  const secondsPerWhole = measureMs * (meter.den ?? 4) / meter.num / 1000;
  if (!Number.isFinite(secondsPerWhole) || secondsPerWhole <= 0) return;
  const detached = new Set<number>();
  for (const line of tune.lines) for (const staff of line.staff ?? []) for (const voice of staff.voices ?? []) {
    for (const event of voice) {
      const note = event as abcjs.VoiceItemNote & { decoration?: string[] };
      if (note.decoration?.some(mark => mark === 'staccato' || mark === 'staccatissimo')) detached.add(note.startChar);
    }
  }
  const audible = tracks.flat().filter(n => n.volume > 0 && n.end > n.start && n.instrument === 'acoustic_grand_piano')
    .sort((a,b) => a.start - b.start);
  const groups: { at: number; notes: Note[]; endBefore: number; reset: boolean }[] = [];
  let ringingEnd = 0;
  let bass = NaN;
  let harmony = '';
  const eps = 1e-6;
  const unit = 1 / secondsPerWhole;
  for (const note of audible) {
    const prior = groups.at(-1);
    if (prior && Math.abs(prior.at - note.start) < eps) prior.notes.push(note);
    else groups.push({ at: note.start, notes: [note], endBefore: 0, reset: false });
  }
  for (const group of groups) {
    group.endBefore = ringingEnd;
    const pitches = [...new Set(group.notes.map(n => n.pitch))].sort((a,b) => a-b);
    const root = pitches[0];
    const chord = [...new Set(pitches.map(p => p % 12))].sort((a,b) => a-b).join(',');
    group.reset = group.at - ringingEnd > .018 * unit || (group.notes.length >= 2 && (root !== bass || chord !== harmony));
    if (group.notes.length >= 2) { bass = root; harmony = chord; }
    ringingEnd = Math.max(ringingEnd,...group.notes.map(n => n.end));
  }
  // Precompute per-pitch re-attacks, pedal changes and true gaps. A same-pitch
  // repeat must still speak distinctly, and tails must never fill a written rest.
  const reset = groups.filter(g => g.reset);
  const repeated = new Map<number, number[]>();
  for (const group of groups) for (const pitch of new Set(group.notes.map(n => n.pitch))) {
    const list = repeated.get(pitch) ?? [];
    list.push(group.at);
    repeated.set(pitch,list);
  }
  function next<T>(list: readonly T[], time: number, at: (x:T) => number): T | undefined {
    let lo = 0, hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (at(list[mid]) < time) lo = mid + 1;
      else hi = mid;
    }
    return list[lo];
  }
  for (const note of audible) {
    if (detached.has(note.startChar) || note.startChar < 0 || (note.end-note.start) < .066 * unit) continue;
    const change = next(reset,Math.max(note.start + eps,note.end - .018 * unit),g => g.at);
    const samePitch = next(repeated.get(note.pitch)!,note.start + eps,x => x);
    const upcoming = next(groups,note.end - .018 * unit,g => g.at);
    if (!upcoming || upcoming.at - upcoming.endBefore > .018 * unit) continue;
    const pedalUp = change
      ? Math.min(change.at, change.endBefore)
      : ringingEnd;
    const holdThrough = Math.min(note.end + maxTail * unit, pedalUp, ringingEnd,
      samePitch !== undefined ? samePitch - .035 * unit : Infinity);
    // The synthesizer groups durations in thousandths of a whole note. Avoid
    // creating almost-identical render buffers for small timing differences.
    const extra = Math.floor((holdThrough-note.end) * 400) / 400;
    if (extra > eps) note.end += extra;
  }
}
