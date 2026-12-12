import { isSustainLevel, type SustainLevel } from './pianoSustain';
const keepSeconds = [0, .1, .2, .36];
const choices = new WeakMap<MIDIOutput, SustainLevel>();

// Remember only deliberate choices for this browser's output ID, not its
// bank, tone or permission. Unspecified external tones can be non-pianos.
const key = (output: MIDIOutput) => 'psalter.midiSustain.' + output.id;
export function midiSustain(output: MIDIOutput, isPiano: boolean): SustainLevel {
  const selected = choices.get(output);
  if (selected !== undefined) return selected;
  try {
    const stored = localStorage.getItem(key(output));
    if (stored !== null && /^[0-3]$/.test(stored)) return Number(stored) as SustainLevel;
  } catch { /* Keep Web MIDI usable without storage. */ }
  return isPiano ? 3 : 0;
}

export function setMidiSustain(output: MIDIOutput, level: number) {
  if (!isSustainLevel(level)) return;
  choices.set(output, level);
  try { localStorage.setItem(key(output), String(level)); }
  catch { /* Keep the active session's choice. */ }
}
type NoteEvent = { at: number; pitch: number; velocity: number };
type PedalEvent = { at: number; pitch: -1; velocity: 0 | 127 };

export function planMidiSustain(events: NoteEvent[], level: number, detached: { start: number; end: number }[]) {
  const duration = keepSeconds[level];
  if (!duration) return events;

  const groups: { at: number; attack: boolean; release: boolean; playable: boolean; chord: boolean; silent: boolean; cut: number }[] = [];
  const down = new Set<number>();
  for (let i = 0; i < events.length;) {
    const at = events[i].at, before = down.size;
    let attack = false, release = false;
    do {
      const { pitch, velocity } = events[i++];
      if (velocity) { attack = true; down.add(pitch); }
      else { release = true; down.delete(pitch); }
    } while (events[i]?.at === at);
    // Only carry a released pitch beneath other held notes. Silence and
    // every new attack (including repeats) always get a fresh pedal.
    groups.push({ at, attack, release, playable: before >= 2 && down.size > 0, chord: down.size >= 2, silent: !down.size, cut: Infinity });
  }
  let cutoff = Infinity;
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    g.cut = cutoff;
    if (g.attack || g.silent) cutoff = g.at;
  }
  detached.sort((a, b) => a.start - b.start);
  const pedal: PedalEvent[] = [];
  let horizon = -1, nextDetached = 0;
  for (const { at, attack, release, playable, cut } of groups) {
    if (!release || attack || !playable || at < horizon) continue;
    while (detached[nextDetached]?.end <= at) nextDetached++;
    const start = detached[nextDetached]?.start ?? Infinity;
    // Give the damper time to lift ahead of a new onset or written silence.
    const end = Math.min(at + duration, Math.min(cut, start) - .008);
    if (end - at < .02) continue;
    pedal.push({ at, pitch: -1, velocity: 127 }, { at: end, pitch: -1, velocity: 0 });
    horizon = end;
  }
  // Pedal resonance is useful on chords that release together, too, even
  // when there is no tail to carry. Settle the attack first and lift before
  // any key transition; these windows do not overlap those from releases.
  nextDetached = 0;
  for (let i = 0; i + 1 < groups.length; i++) {
    const { at, attack, chord } = groups[i];
    if (!attack || !chord) continue;
    while (detached[nextDetached]?.end <= at) nextDetached++;
    const blockedAt = detached[nextDetached]?.start ?? Infinity;
    const end = Math.min(groups[i+1].at, blockedAt) - .008;
    const start = Math.max(at + .025, end - duration);
    if (end - start >= .02) pedal.push({ at: start, pitch: -1, velocity: 127 }, { at: end, pitch: -1, velocity: 0 });
  }
  // Existing note packets retain their order and timestamps. At a release
  // captured by the pedal, CC64 arrives before the note-off.
  return [...pedal, ...events].sort((a, b) => a.at - b.at);
}
