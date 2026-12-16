import type abcjs from 'abcjs';
import type { prepareAudioPlayback } from './audioPlayback';
import { markCasioToneSent, midiChannelIndex, midiProfile, midiToneUsesPianoSustain, resolvedMidiTone } from './midiTones';
import { applyPanelEffects } from './midiPanelEffects';
import { midiSustain, planMidiSustain } from './midiSustain';
// Use the same note-map conversion as CreateSynth.prime, without fetching samples.
// @ts-expect-error ABCJS 6.7.0 has no declaration for this internal module.
import createNoteMap from 'abcjs/src/synth/create-note-map.js';

type Transition = { at: number; pitch: number; velocity: number };

// ABCJS 6.7.0 applies this overlap to pitch-level slurs and tenuto but
// ignores slurs on chord elements. Retain written spans by staff and voice
// so a nested mark or another staff's matching label cannot close a slur.
const legatoWhole = 0.001;

const MIDI_INTER_VERSE_PAUSE_SECONDS = 0.5;
function writtenSlurSpans(tune: abcjs.TuneObject) {
  const chord = new Set<number>(), straight = new Set<number>(), detached = new Set<number>();
  const lanes = new Map<string, Map<number, boolean>>();
  for (const line of tune.lines) line.staff?.forEach((staff, staffIndex) => staff.voices?.forEach((voice, voiceIndex) => {
    const id = staffIndex + '/' + voiceIndex;
    const open = lanes.get(id) ?? new Map<number, boolean>();
    lanes.set(id, open);
    for (const element of voice) {
      if (element.el_type !== 'note') continue;
      const note = element as abcjs.VoiceItemNote & { startSlur?: { label: number }[]; endSlur?: number[]; decoration?: string[] };
      for (const start of note.startSlur ?? []) open.set(start.label, true);
      for (const pitch of note.pitches ?? []) {
        for (const start of pitch.startSlur ?? []) open.set(start.label, false);
        for (const end of pitch.endSlur ?? []) open.delete(end);
      }
      // ABCJS can store a single-note slur's end on a following chord.
      for (const end of note.endSlur ?? []) open.delete(end);
      if (note.rest) continue;
      if (note.decoration?.some(mark => mark === 'staccato' || mark === 'staccatissimo')) detached.add(note.startChar);
      if ([...open.values()].includes(true) && !note.decoration?.includes('staccato')) chord.add(note.startChar);
      if (!open.size && !note.decoration?.includes('tenuto') && !note.pitches?.some(p => p.startTie)) straight.add(note.startChar);
    }
  }));
  return { chord, straight, detached };
}

const wholeTicks = (whole: number) => Math.round(whole * 1e6);
const legatoTicks = wholeTicks(legatoWhole);

/** Only adjust an adjacent attack, not a rest, staccato, or a tied note with
 * an extended release. A slurred same-pitch note still has two attacks:
 * the first release goes before the repeat, without cutting another track. */
function applyMidiArticulation(tune: abcjs.TuneObject, tracks: abcjs.NoteMapTrack[], flat: abcjs.AudioTracks) {
  const spans = writtenSlurSpans(tune);
  return { detached: spans.detached, tracks: tracks.map((track, index) => {
    const raw = flat.tracks[index].filter((event): event is abcjs.AudioTrackNoteItem => event.cmd === 'note' && event.duration > 0);
    const starts = new Set<number>();
    const pitched = new Map<number, Set<number>>();
    for (const note of track) {
      if (note.volume <= 0) continue;
      const tick = wholeTicks(note.start);
      starts.add(tick);
      const pitch = pitched.get(note.pitch) ?? new Set<number>();
      pitch.add(tick);
      pitched.set(note.pitch, pitch);
    }
    return track.map((note, noteIndex) => {
      if (note.volume <= 0) return note;
      const released = wholeTicks(note.end);
      const repeated = pitched.get(note.pitch);
      if (raw[noteIndex]?.gap === -legatoWhole && released - legatoTicks > wholeTicks(note.start) &&
        (spans.straight.has(note.startChar) || repeated?.has(released - legatoTicks))) {
        return { ...note, end: (released - legatoTicks) / 1e6 };
      }
      if (spans.chord.has(note.startChar) && starts.has(released) && !repeated?.has(released)) {
        return { ...note, end: (released + legatoTicks) / 1e6 };
      }
      return note;
    });
  }) };
}

/** Channel 1 works with a single-timbre piano. Merge simultaneous unisons;
 * only the last release can silence a pitch still held by another part. */
function transitions(tracks: abcjs.NoteMapTrack[], secondsPerWhole: number, offset: number) {
  const events: Transition[] = [];
  for (const track of tracks) for (const note of track) {
    if (note.volume <= 0 || note.end * secondsPerWhole <= offset) continue;
    if (!Number.isInteger(note.pitch) || note.pitch < 0 || note.pitch > 127 || note.cents ||
      !Number.isFinite(note.start + note.end + note.volume) || note.end <= note.start) {
      throw new Error('This score cannot be played on a MIDI keyboard. Choose a built-in instrument.');
    }
    const at = Math.max(offset, note.start * secondsPerWhole);
    events.push({ at, pitch: note.pitch, velocity: Math.max(1, Math.min(127, Math.round(note.volume))) },
      { at: note.end * secondsPerWhole, pitch: note.pitch, velocity: 0 });
  }
  if (!events.length) throw new Error('No playable MIDI notes. Try another part or start point.');
  // Releases before re-attacks, loudest voice first when several start together.
  events.sort((a,b) => a.at - b.at || (a.velocity && b.velocity ? b.velocity - a.velocity : a.velocity - b.velocity));
  const counts = new Map<number,number>();
  return events.filter(({ pitch, velocity }) => {
    const held = counts.get(pitch) ?? 0;
    counts.set(pitch, held + (velocity ? 1 : -1));
    return velocity ? held === 0 : held === 1;
  });
}

/** Same clock contract as the stopped, primed ABCJS buffer. Use Web MIDI's
 * performance timeline for both note messages and the highlighting loop. */
export function prepareMidiPlayback(output: MIDIOutput, audio: ReturnType<typeof prepareAudioPlayback>,
  options: abcjs.SynthOptions, measureOverride: number | undefined, onEnded: () => void, onFailure: () => void,
  repeat: { count: number; limitMs?: number; gapSeconds?: number; noteVelocityScale?: number; onRepeat: () => void },
  arrange?: (tracks: abcjs.NoteMapTrack[], millisecondsPerMeasure: number) => void) {
  const sequence = audio.tune.setUpAudio(options);
  const meter = audio.tune.getMeterFraction();
  const meterSize = meter.den ? meter.num / meter.den : 1;
  const millisecondsPerMeasure = measureOverride ?? audio.tune.millisecondsPerMeasure(sequence.tempo);
  const secondsPerWhole = millisecondsPerMeasure / 1000 / meterSize;
  if (!Number.isFinite(secondsPerWhole) || secondsPerWhole <= 0) throw new Error('Invalid MIDI tempo.');
  const { tracks, detached } = applyMidiArticulation(audio.tune, audio.sequenceCallback(createNoteMap(sequence)), sequence);
  // Arrange listening-only Shuffle before MIDI transitions and hardware sustain.
  arrange?.(tracks, millisecondsPerMeasure);
  let sustain = 0, channel = 0, noteOff = 0x80;
  const pedal = (value: number, at?: number) => output.send([0xb0 | channel, 64, value], at);
  const releasePedal = () => { if (sustain) { try { pedal(0); } catch { /* The port can already be physically unplugged. */ } } };
  const eventsFrom = (from: number) => {
    const notes = transitions(tracks, secondsPerWhole, from);
    if (!sustain) return notes;
    const windows = tracks.flat().filter(n => n.volume > 0 && detached.has(n.startChar ?? -1))
      .map(n => ({ start: n.start * secondsPerWhole, end: n.end * secondsPerWhole }));
    return planMidiSustain(notes, sustain, windows);
  };
  let offset = 0, origin = 0, readyAt = 0, running = false, timer: number | undefined;
  const active = new Set<number>();
  function stop() {
    if (!running) return;
    running = false;
    window.clearTimeout(timer);
    // No queued future messages: Chrome exposes send() but not clear().
    // Release the app's pedal before releasing active pitches.
    releasePedal();
    for (const pitch of active) {
      try { output.send([noteOff | channel, pitch, 0]); } catch { break; }
    }
    active.clear();
  }
  return {
    millisecondsPerMeasure, meterSize,
    get currentTime() {
      const now = performance.now() / 1000;
      // A selected start shifts origin backwards. Do not highlight an
      // earlier note during the lead-in before the keyboard plays anything.
      return now < readyAt ? origin - 1 : now;
    },
    get startTimeSec() { return origin; },
    getIsRunning: () => running,
    seek(seconds: number) { offset = seconds; },
    stop,
    start() {
      // Retain this performance's route for release/Stop, even if settings change.
      stop();
      const profile = midiProfile(output);
      channel = midiChannelIndex(profile);
      // Use the common compatibility release for B2 and the P-71/P-45 map.
      noteOff = profile === 'korg-b2' || profile === 'yamaha-p71' ? 0x90 : 0x80;
      const tone = resolvedMidiTone(output);
      sustain = midiSustain(output, midiToneUsesPianoSustain(output));
      let events = eventsFrom(offset);
      const fullPass = offset && repeat.count > 1 ? eventsFrom(0) : events;
      // Generic, Keep current tone, and Roland front-panel never send a patch.
      // The Casio sends a patch only to match a tone captured from the keyboard.
      // The ES120 in Multi-timbral Off accepts Program Change without either bank byte.
      if (tone) {
        if (tone.msb !== undefined && tone.lsb !== undefined) {
          if (profile === 'px-s3000') markCasioToneSent(output, { msb: tone.msb, program: tone.program });
          output.send([0xb0 | channel, 0, tone.msb]);
          output.send([0xb0 | channel, 32, tone.lsb]);
        }
        output.send([0xc0 | channel, tone.program]);
      }
      applyPanelEffects(output, channel);
      if (sustain) pedal(0);
      const nextOrigin = () => performance.now() / 1000 + 0.04;
      readyAt = nextOrigin();
      origin = readyAt - offset;
      running = true;
      let next = 0, pass = 1, awaitingRepeat = false, firstAttack: number | undefined;
      const pump = () => {
        if (!running) return;
        // Schedule against the absolute clock, not a chain of note durations.
        // Never submit a future note-on that Stop would be unable to cancel.
        const now = performance.now();
        while (next < events.length && (origin + events[next].at) * 1000 <= now) {
          const { at, pitch, velocity } = events[next++];
          if (pitch === -1) { pedal(velocity, (origin + at) * 1000); continue; }
          if (velocity) {
            firstAttack ??= now;
            if (awaitingRepeat && repeat.limitMs !== undefined && now - firstAttack >= repeat.limitMs) {
              stop(); onEnded(); return;
            }
            awaitingRepeat = false;
          }
          // Adjust the keystroke, not channel volume, sustain, or note-off.
          const strike = velocity ? Math.max(1, Math.round(velocity * (repeat.noteVelocityScale ?? 1))) : 0;
          output.send([(velocity ? 0x90 : noteOff) | channel, pitch, strike], (origin + at) * 1000);
          if (velocity) active.add(pitch);
          else active.delete(pitch);
        }
        if (next === events.length) {
          releasePedal();
          const nextPassOrigin = nextOrigin() + (repeat.gapSeconds ?? MIDI_INTER_VERSE_PAUSE_SECONDS);
          if (pass >= repeat.count || (repeat.limitMs !== undefined && firstAttack !== undefined &&
            (nextPassOrigin + (fullPass.find(e => e.pitch >= 0 && e.velocity)?.at ?? 0)) * 1000 - firstAttack >= repeat.limitMs)) {
            running = false;
            onEnded();
            return;
          }
          pass++;
          events = fullPass;
          next = 0;
          awaitingRepeat = true;
          origin = readyAt = nextPassOrigin;
          repeat.onRepeat();
        }
        const delay = (origin + events[next].at) * 1000 - performance.now();
        timer = window.setTimeout(() => {
          try { pump(); } catch { stop(); onFailure(); }
        }, Math.max(1, Math.ceil(delay)));
      };
      pump();
    },
  };
}
