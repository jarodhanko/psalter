import abcjs from 'abcjs';
import { sourceGrace } from './sourceGrace';
import { readSingleOverlay } from './singleOverlay';

/** Deliberately fail-closed ABCJS 6.7 adapter. No audio methods live here. */
export const TRACKING_UNSUPPORTED = 'Note following and note-start selection are unavailable for this score layout. Play still starts at the beginning.';
const close = (a: number, b: number) => Math.abs(a - b) < 0.000003;
const fail = (code = 'unsupported'): never => { throw Object.assign(new Error(TRACKING_UNSUPPORTED), { code }); };
export { close as closeTrackingTime, fail as unsupportedTracking };
export type WrittenNote = abcjs.VoiceItemNote & { currentTrackWholeNotes?: number | number[]; midiPitches?: abcjs.MidiPitch[]; gracenotes?: (abcjs.AbcElemPitch & { duration:number; acciaccatura?:boolean })[]; midiGraceNotePitches?:abcjs.MidiGracePitches; startTriplet?: number; endTriplet?: boolean; tripletMultiplier?: number; tripletR?: number };
export type Segment = { key: string; head: number; start: number; end: number };
export type Attack = { ornament?: {track:number; parent:string}; unison?: {track:number; slot:number}; span: string; pitch: number; start: number; end: number; soundEnd: number; articulationGap: number; segments: Segment[] };
export type WrittenEvent = { grace?: WrittenEvent; graceMidi?:number; stroke?:boolean; key: string; span: string; voice: string; signature: string; note?: WrittenNote; effectiveDuration?: number };
type Event = WrittenEvent;
export type ScorePartSchedule = (native: TrackingSchedule, secondsPerWhole: number) => TrackingSchedule;
export type WrittenScore = { visibleTies?: ScorePartSchedule; abc: string; openingTempo?: number; sparseOverlay?: boolean; previewTuplets: boolean; voices: Map<string, Event[]>; notes: Map<string, Event>; attacks: Attack[] };
export type TrackingSelection = Readonly<{ song: string; key: string; copy: number; head?: number }>;
export type TrackingInterval = Readonly<{ key: string; head: number; start: number; end: number }>;
export type TrackingSchedule = Readonly<{ intervals: readonly TrackingInterval[]; starts: Readonly<Record<string, number>> }>;
export type CapturedTrackingSequence = Readonly<{ source: string; fermataTime?: (writtenTime: number) => number; before: readonly (readonly Readonly<abcjs.NoteMapTrackItem>[])[]; after: readonly (readonly Readonly<abcjs.NoteMapTrackItem>[])[] }>;
type VisibleScore = { host: HTMLElement; source: string; copy: number; supported: boolean };
export type DirectRegistration = VisibleScore & {
  direct: true; layerSong?:string; hiddenHeads?:readonly number[]; tune?: never; model: DirectScoreModel; steps?: number; learner?: boolean; onUnsupported: () => void;
  bindHeads: (canonical: WrittenScore, registration: DirectRegistration) => VisibleHead[];
};
export type NativeRegistration = VisibleScore & { tune: abcjs.TuneObject; transpose?: number; direct?: false; learner?: boolean; tiedParts?: (written: WrittenScore, registration: NativeRegistration) => { heads: VisibleHead[]; schedule: ScorePartSchedule } | undefined };
export type VisibleScoreRegistration = NativeRegistration | DirectRegistration;
export type RegisterVisibleScore = (render: VisibleScoreRegistration) => () => void;

export const spanOf = (note: { startChar?: number; endChar?: number }, offset = 0) => {
  if (!Number.isInteger(note.startChar) || !Number.isInteger(note.endChar) || note.startChar! < 0 || note.endChar! <= note.startChar!) return fail('invalid-source-offset');
  return `${note.startChar! + offset}:${note.endChar! + offset}`;
};

/** Explicit V: ownership plus a complete per-voice musical stream witness.
 * Indices are used only after comparing every event and every playback occurrence.
 * Lyrics, headings, system breaks and staff re-grouping do not define identity. */
export function readWrittenScore(abc: string, previewTuplets = false): WrittenScore {
  if (abcjs.signature !== 'abcjs-basic v6.7.0') return fail('abcjs-version');
  // This exact shipped hymn directive changes attack velocities only. The
  // preview also verifies its actual synth callback; every other MIDI timing
  // or accompaniment directive stays behind the original guard.
  const directives = previewTuplets ? abc.replace(/^%%MIDI beat 127 125 110 1[ \t]*\r?$/gm, '') : abc;
  if (/(?:^|\n)%%(?:MIDI.*(?:drum|transpose|beat|gchord)|swing)\b/.test(directives)) return fail('audio-directive');
  const overlaySource = previewTuplets ? abc.replace(/^[ \t]*(?:%[^\n]*|[TCZONWSHBFDw]:[^\n]*)$/gm, '')
    .replace(/^([ \t]*V:[^\n]*)$/gm, line => line.replace(/"[^"\n]*"/g, '')) : abc;
  let overlay: ReturnType<typeof readSingleOverlay>;
  if (/&/.test(overlaySource)) {
    overlay=previewTuplets ? readSingleOverlay(abc) : undefined;
    if(!overlay)return fail('ampersand-or-overlay');
  }
  const tune = abcjs.parseOnly(abc)[0];
  if (!tune || tune.warnings?.length) return fail('abcjs-parse-warning');
  // A single literal tempo before the first written event is
  // not a mid-score tempo change. Its synth timeline must still match below.
  const tempos = previewTuplets ? [...abc.matchAll(/\[Q:[^\]]+\]/g)] : [];
  const marking = tempos.length === 1 ? /^\[Q:1\/(2|4)=(\d{1,3})\]$/.exec(tempos[0][0]) : undefined;
  const openingTempo = marking ? tempos[0].index : undefined;
  const firstNote = openingTempo === undefined ? -1 : Math.min(...tune.lines.flatMap(line =>
    (line.staff ?? []).flatMap(staff => (staff.voices ?? []).flatMap(lane =>
      lane.filter(item => item.el_type === 'note').map(item => item.startChar ?? -1)))));
  // Pinned abcjs interprets the marked unit relative to this meter's beat.
  // In particular a quarter is one third of the natural beat in 6/4.
  const anchoredBpm = marking && openingTempo !== undefined && openingTempo < firstNote
    ? Number(marking[2]) / Number(marking[1]) / tune.getBeatLength() : undefined;
  const sequence = tune.setUpAudio({ chordsOff: true, ...(anchoredBpm ? {qpm:anchoredBpm} : {}) });
  const changes = [...abc.matchAll(/(?:^V:|\[V:)[ \t]*([^\s\]]+)/gm)].map(match => ({ start: match.index!, voice: match[1] }));
  const owner = (position: number) => [...changes].reverse().find(change => change.start <= position)?.voice ?? (changes.length ? fail() : 'default');
  const voices = new Map<string, Event[]>(), notes = new Map<string, Event>();
  for (const line of tune.lines) for (const [staffIndex,staff] of (line.staff ?? []).entries()) for (const [laneIndex,lane] of (staff.voices ?? []).entries()) for (const item of lane) {
    if (item.el_type === 'tempo') {
      if (openingTempo === undefined || item.startChar !== openingTempo || openingTempo >= firstNote) return fail('inline-tempo');
      continue;
    }
    if (item.el_type !== 'note' && item.el_type !== 'bar') continue;
    const span = spanOf(item), origin=owner(item.startChar!);
    if (origin !== owner(item.endChar! - 1)) return fail('source-crosses-voice');
    const voice=overlay?overlay(staffIndex,laneIndex,item,origin):origin;
    if(voice===false)continue;
    if(!voice)return fail('ambiguous-overlay-lane');
    const key = `${voice}@${span}`;
    let signature: string;
    if (item.el_type === 'note') {
      const note = item as WrittenNote;
      if (!previewTuplets && (note.startTriplet || 'endTriplet' in note)) return fail('tuplet');
      if (!Number.isFinite(note.duration) || note.duration <= 0) return fail('written-duration');
      // abcjs 6.7 also emits "whole" for a native whole-measure rest.
      const restType: string | undefined = note.rest?.type;
      if (restType && !['rest', 'invisible'].includes(restType) && !(previewTuplets && restType === 'whole')) return fail('rest-kind');
      if (notes.has(span)) return fail('ambiguous-written-span');
      const starts = [note.currentTrackWholeNotes].flat();
      if (!starts.length || starts.some(start => !Number.isFinite(start))) return fail('repeat-occurrence');
      // Accidentals and tie endpoints are part of the witness; do not accept pitch-only matches.
      signature = JSON.stringify(['note', note.duration, note.startTriplet, note.endTriplet, note.tripletR, note.tripletMultiplier, note.rest?.type, note.pitches?.map(p => [p.pitch, p.accidental, !!p.startTie, !!p.endTie]), starts]);
      const event: Event = { key, span, voice, signature, note };
      if (note.gracenotes?.length) {
        if(!previewTuplets)return fail('grace-note');
        event.grace=sourceGrace(abc,event,fail);
        if(notes.has(event.grace.span))return fail('ambiguous-written-span');
        notes.set(event.grace.span,event.grace);
      }
      notes.set(span, event);
      const list = voices.get(voice) ?? []; list.push(event); voices.set(voice, list);
    } else {
      signature = JSON.stringify(['bar', item.type, item.startEnding, item.endEnding]);
      const list = voices.get(voice) ?? []; list.push({ key, span, voice, signature }); voices.set(voice, list);
    }
  }
  const attacks: Attack[] = [];
  const unison = (span: string) => {
    const event = notes.get(span)?.note, pitches = event?.pitches;
    if (!previewTuplets || pitches?.length !== 2 || pitches[0].pitch !== pitches[1].pitch ||
        pitches[0].accidental !== pitches[1].accidental || pitches.some(p => p.startTie || p.endTie)) return false;
    const [begin,end] = span.split(':').map(Number);
    return /^\s*\[([_=\^]?[A-Ga-g][,']*)\1\][\d/]*\)*\s*$/.test(abc.slice(begin,end));
  };
  for (const [trackIndex,track] of sequence.tracks.entries()) for (const [index,note] of track.entries()) {
    if (note.cmd !== 'note') continue;
    if ((note as abcjs.AudioTrackNoteItem & {style?:string}).style==='grace') {
      const next=track[index+1];
      if(!previewTuplets || note.startChar!==undefined || note.endChar!==undefined || next?.cmd!=='note')return fail('unowned-synth-grace');
      const parent=spanOf(next),event=notes.get(parent),g=event?.grace;
      if(!g?.note || g.graceMidi!==note.pitch || g.note.currentTrackWholeNotes!==note.start || !close(g.effectiveDuration!,note.duration) ||
        !close(next.start,note.start+note.duration) || event!.note!.midiGraceNotePitches![0].volume!==note.volume ||
        note.instrument!==next.instrument || note.gap || (note as {cents?:number}).cents)return fail('unowned-synth-grace');
      attacks.push({ornament:{track:trackIndex,parent},span:g.span,pitch:note.pitch,start:note.start,end:next.start,soundEnd:next.start,
        articulationGap:0,segments:[{key:g.key,head:0,start:note.start,end:next.start}]});
      continue;
    }
    const span = spanOf(note);
    if (!notes.has(span) || !Number.isInteger(note.pitch) || !Number.isFinite(note.start) || !Number.isFinite(note.duration) || note.duration <= 0 || !Number.isFinite(note.gap ?? 0) || ((note as abcjs.AudioTrackNoteItem & { cents?: number }).cents ?? 0) !== 0) return fail('audio-span-or-pitch');
    const same = attacks.filter(a => a.span === span && a.pitch === note.pitch && close(a.start,note.start));
    let duplicate: Attack['unison'];
    if (same.length) {
      const prev=track[index-1];
      if (same.length!==1 || !unison(span) || prev?.cmd!=='note' || prev.startChar!==note.startChar ||
          prev.endChar!==note.endChar || prev.pitch!==note.pitch || prev.start!==note.start || prev.duration!==note.duration ||
          prev.volume!==note.volume || prev.instrument!==note.instrument || prev.gap!==note.gap ||
          same[0]!==attacks.at(-1)) return fail('ambiguous-attack');
      same[0].unison={track:trackIndex,slot:0}; duplicate={track:trackIndex,slot:1};
    }
    attacks.push({ ...(duplicate ? {unison:duplicate} : {}), span, pitch: note.pitch, start: note.start, end: note.start + note.duration, soundEnd: note.start + note.duration - Math.min(note.gap ?? 0, note.duration * 2 / 3), articulationGap:note.gap ?? 0, segments: [] });
  }
  for (const events of voices.values()) {
    events.sort((a, b) => Number(a.span.split(':')[0]) - Number(b.span.split(':')[0]));
    const ties = new Map<number, Attack[]>();
    let remaining = 0, multiplier = 1;
    for (const event of events) {
      const { key, span, note } = event;
      if (!note) continue;
      if (note.startTriplet) {
        if (!previewTuplets || remaining || note.startTriplet !== 3 || (note.tripletR !== 3 && note.tripletR !== 2) ||
            !close(note.tripletMultiplier ?? NaN, 2 / 3)) return fail('unsupported-tuplet');
        remaining = note.tripletR; multiplier = 2 / 3;
      }
      const duration = note.duration * multiplier;
      event.effectiveDuration = duration;
      if (remaining) {
        remaining--;
        if (!!note.endTriplet !== (remaining === 0)) return fail('tuplet-endpoint');
        if (!remaining) multiplier = 1;
      } else if (note.endTriplet) return fail('tuplet-endpoint');
      if (note.rest) continue;
      const starts = [note.currentTrackWholeNotes].flat() as number[];
      const own = attacks.filter(attack => attack.span === span);
      let attackPitch = 0;
      const pitches = note.pitches ?? [];
      if (!pitches.length || new Set(pitches.map(p => p.pitch)).size !== pitches.length && !unison(span)) return fail('duplicated-pitch-or-empty-chord');
      const distinctMidi = (note.midiPitches ?? []).map(pitch => pitch.pitch);
      for (const [head, pitch] of pitches.entries()) {
        const midi = pitch.endTie ? undefined : distinctMidi[attackPitch++];
        const linked = pitch.endTie ? ties.get(pitch.pitch) : own.filter(a => a.pitch === midi && (!a.unison || a.unison.slot===head));
        if (!linked || linked.length !== starts.length) return fail('repeat-or-tie-attack-count');
        for (const opening of starts) {
          const start=opening+(event.grace?.effectiveDuration??0);
          const end=opening+duration;
          const matches = linked.filter(a => pitch.endTie ? close(a.segments.at(-1)?.end ?? -1, start) : close(a.start, start));
          if (matches.length !== 1 || end > matches[0].end + 0.000003) return fail('tie-or-attack-alignment');
          matches[0].segments.push({ key, head, start, end });
        }
        if (pitch.startTie) ties.set(pitch.pitch, linked); else ties.delete(pitch.pitch);
      }
      if (attackPitch !== distinctMidi.length) return fail('unmatched-chord-pitch');
    }
    if (ties.size || remaining) return fail('unclosed-tie-or-tuplet');
  }
  if (attacks.some(a => !a.segments.length || !close(a.segments[0].start, a.start) || !close(a.segments.at(-1)!.end, a.end))) return fail('written-and-synth-duration');
  return { abc, voices, notes, attacks, previewTuplets, openingTempo:anchoredBpm, sparseOverlay:!!overlay };
}

/** Preserve attack/segment order while indexing realized pitches and every
 * repeat pass once, including ties that share an attack across written events. */
function soundsByWrittenEvent(score: WrittenScore, steps = 0): Map<string, number[][]> {
  const byEvent = new Map<string, number[][]>();
  for (const attack of score.attacks) {
    for (const segment of attack.segments) {
      let sounds = byEvent.get(segment.key);
      if (!sounds) { sounds = []; byEvent.set(segment.key, sounds); }
      sounds.push([attack.pitch + steps, segment.head, segment.start, segment.end]);
    }
  }
  return byEvent;
}

type WrittenTransform = { steps: number; learner: boolean };

function transformSignature(event: Event, transform: WrittenTransform): string {
  if (!event.note || (!transform.steps && !transform.learner)) return event.signature;
  const n = event.note;
  // Written spelling and explicit cautionaries are separately checked against
  // Standard's transformed score during qualification. Keep head order, ties,
  // tuplets, rests, durations, and every performed occurrence in this witness.
  return JSON.stringify([n.duration, n.startTriplet, n.endTriplet, n.tripletR, n.tripletMultiplier,
    n.rest?.type, n.pitches?.map(p => [transform.steps ? null : p.pitch, !!p.startTie, !!p.endTie]),
    [n.currentTrackWholeNotes].flat()]);
}

export function validateWrittenProjection(canonical: WrittenScore, projected: WrittenScore,
    transform: WrittenTransform = {steps:0, learner:false}): Map<string, Event> {
  const result = new Map<string, Event>();
  const originalSounds = soundsByWrittenEvent(canonical, transform.steps);
  const projectedSounds = canonical === projected && !transform.steps ? originalSounds : soundsByWrittenEvent(projected);
  for (const [voice, projectedEvents] of projected.voices) {
    const original = canonical.voices.get(voice);
    if (!original) return fail('unowned-voice');
    if (original.length !== projectedEvents.length) return fail('written-event-count');
    if (original.some((event, index) => transformSignature(event, transform) !== transformSignature(projectedEvents[index], transform))) return fail('written-event-or-repeat');
    projectedEvents.forEach((event, index) => {
      if (!event.note) return;
      // Validate realized pitch, duration, tie head, and every repeat occurrence too.
      // This catches key/clef/MIDI changes even when written note letters match.
      if (JSON.stringify(originalSounds.get(original[index].key)) !== JSON.stringify(projectedSounds.get(event.key))) return fail('performed-pitch-or-tie');
      const a=original[index].grace,b=event.grace;
      if(a || b){
        if(!a||!b||a.stroke!==b.stroke || transformSignature(a,transform)!==transformSignature(b,transform) ||
           JSON.stringify(originalSounds.get(a.key))!==JSON.stringify(projectedSounds.get(b.key)))return fail('grace-projection');
        result.set(b.span,a);
      }
      result.set(event.span, original[index]);
    });
  }
  if (!result.size) return fail();
  return result;
}

/** Snapshot only after existing muting and fermata transforms have completed. */
export function captureTrackingSequence(source: string, before: abcjs.NoteMapTrack[], after: abcjs.NoteMapTrack[]): CapturedTrackingSequence {
  const freeze = (tracks: abcjs.NoteMapTrack[]) => Object.freeze(tracks.map(track => Object.freeze(track.map(note => Object.freeze({ ...note })))));
  return Object.freeze({ source, before: freeze(before), after: freeze(after) });
}

export type VisibleHead = {
  labelVoice?:string;
  key: string; head: number; element: SVGElement; copy: number;
  voice: string; onset: number; description: string; individual?: boolean;
};

const accidentals: Record<string, string> = { sharp: ' sharp', flat: ' flat', natural: ' natural', dblsharp: ' double sharp', dblflat: ' double flat', quartersharp: ' quarter sharp', quarterflat: ' quarter flat' };
const durations: Record<number, string> = { 1: 'whole note', 0.75: 'dotted half note', 0.5: 'half note', 0.375: 'dotted quarter note', 0.25: 'quarter note', 0.1875: 'dotted eighth note', 0.125: 'eighth note', 0.0625: 'sixteenth note' };

// Use the already-verified attacks, including tie continuations. When a
// repeat gives the same written head different pitches, leave its spelling alone.
export function effectiveNotePitches(score: WrittenScore): (key: string, head: number) => number | undefined {
  const pitches = new Map<string, number | null>();
  for (const attack of score.attacks) for (const segment of attack.segments) {
    const id = segment.key + ':' + segment.head;
    if (!pitches.has(id)) pitches.set(id, attack.pitch);
    else if (pitches.get(id) !== attack.pitch) pitches.set(id, null);
  }
  return (key, head) => pitches.get(key + ':' + head) ?? undefined;
}

/** Describe the rendered note, including transposition and this copy's lyrics.
 * Written pitch/word context is useful without asking anyone to count notes. */
export function visibleNoteDescription(note: abcjs.VoiceItemNote, pitch: NonNullable<abcjs.VoiceItemNote['pitches']>[number], effectiveMidi?: number): string {
  const letter = 'CDEFGAB'[((pitch.pitch % 7) + 7) % 7];
  const octave = Math.floor(pitch.pitch / 7) + 4;

  const naturalMidi = 12 * (octave + 1) + [0, 2, 4, 5, 7, 9, 11]['CDEFGAB'.indexOf(letter)];
  const difference = effectiveMidi === undefined ? 0 : effectiveMidi - naturalMidi;
  const implied = ({ '-2': ' double flat', '-1': ' flat', 1: ' sharp', 2: ' double sharp' } as Record<number, string>)[difference];
  const accidental = accidentals[pitch.accidental ?? ''] ?? implied ?? '';

  // Keep lyric row positions, including repeated words and skipped rows.
  // These are positions within the rendered copy, not global stanza numbers.
  const lyrics = (note as abcjs.AbcElem).lyric?.map((lyric, index) => ({ row: index + 1, syllable: lyric?.syllable.trim() ?? '' }));
  const audible = lyrics?.filter(lyric => lyric.syllable);
  const lyricDescription = !audible?.length ? undefined : lyrics?.length === 1
    ? `lyrics ${audible[0].syllable}`
    : `lyrics, ${audible.map(({ row, syllable }) => `row ${row}: ${syllable}`).join('; ')}`;
  return [`written ${letter}${accidental} ${octave}`, durations[note.duration] ?? 'note',
    lyricDescription,
    pitch.endTie ? 'tied continuation' : undefined].filter(Boolean).join(', ');
}
/** Model captured before abc2svg applies clefs, line wrapping or unison merging.
 * Glyph indices follow model order. Their DOM order may change on every redraw. */
export type DirectScoreModel = readonly (readonly [
  voice: string, events: readonly (readonly [start: number, end: number, duration: number, pitches: readonly number[], grace?:readonly [start:number,end:number,pitch:number,stroke:boolean]])[]
])[];
export function bindVisibleHeads(canonical: WrittenScore, registration: VisibleScoreRegistration, silentCue = false): VisibleHead[] {
  if (!registration.supported || !registration.host.isConnected) return fail();
  if (registration.direct) return registration.bindHeads(canonical, registration);
  // Cautionaries may alter explicit ABC spellings, but pitch, duration, repeats
  // and ties must still match before mapping visible heads to playback.
  const visible = readWrittenScore(registration.source, canonical.previewTuplets);
  const effectivePitch = effectiveNotePitches(visible);
  // Keep note identity based on source; speak the native visual pitch.
  const requested = registration.transpose ?? 0;
  const labelShift = Number.isInteger(requested)
    && ((registration.tune as { visualTranspose?: number }).visualTranspose ?? 0) === requested
    ? requested : 0;
  const projection = validateWrittenProjection(canonical, visible, { steps: 0, learner: registration.learner === true });
  // ABCJS automatic wrapping reparses TuneBook's stripped source; a direct
  // render keeps the original prefix offset. Qualify this one exact source
  // relationship, then require the entire note-span set to match one convention.
  let offset = 0;
  const prefix = /^[ \t\r\n]+/.exec(registration.source)?.[0];
  // Wrapped abcjs also strips non-musical source comments before the first X:.
  // Verify the exact parser text and every note span before accepting that offset.
  // 94A, like the reviewed direct engravings, has an exact pre-X comment.
  const preamble = (canonical.previewTuplets || silentCue) && /^(?:(?:[ \t]*%[^%\n][^\n]*|[ \t]*)\r?\n)+(?=X:)/.exec(registration.source)?.[0];
  const stripped = preamble || prefix;
  if (stripped) {
    const book = new abcjs.TuneBook(registration.source);
    if (book.header || book.tunes.length !== 1 || book.tunes[0].startPos !== stripped.length ||
      book.tunes[0].abc !== registration.source.slice(stripped.length).trimEnd()) return fail();
    const notes = registration.tune.lines.flatMap(line => line.staff ?? []).flatMap(staff => staff.voices ?? []).flat()
      .filter(item => item.el_type === 'note');
    const matches = (shift: number) => {
      const spans = new Set(notes.map(note => spanOf(note, shift)));
      return spans.size === notes.length && spans.size === projection.size && [...spans].every(span => projection.has(span));
    };
    if (!matches(0)) {
      offset = stripped.length;
      if (!matches(offset)) return fail();
    }
  }
  const heads: VisibleHead[] = [], seen = new Set<string>(), glyphs = new Set<SVGElement>();
  for (const line of registration.tune.lines) for (const staff of line.staff ?? []) for (const voice of staff.voices ?? []) for (const item of voice) {
    if (item.el_type !== 'note' || item.rest) continue;
    const span = spanOf(item, offset), written = projection.get(span), absolute = (item as abcjs.AbcElem).abselem;
    if (!written?.note || seen.has(span) || !absolute || absolute.heads.length !== written.note.pitches?.length) return fail();
    seen.add(span);
    if (silentCue && written.voice === 'CUE') continue;
    const sourceOrder = written.note.pitches!.map((pitch, index) => ({ pitch: pitch.pitch, index })).sort((a, b) => a.pitch - b.pitch);
    const renderedPitches = item.pitches;
    if (!renderedPitches || renderedPitches.length !== sourceOrder.length) return fail();
    for (const [order, glyph] of absolute.heads.entries()) {
      if (glyph.pitch !== renderedPitches[order].verticalPos || (order > 0 && renderedPitches[order].pitch <= renderedPitches[order - 1].pitch)) return fail();
      const head = sourceOrder[order].index;
      const element = (glyph as abcjs.RelativeElement & { graphelem?: SVGElement }).graphelem;
      // Coalesced/unison glyph ownership is not established by this adapter.
      // Reject shared nodes rather than let one voice erase another's red state
      // or choose an arbitrary owner on a tap.
      if (!element || !registration.host.contains(element) || glyphs.has(element)) return fail();
      glyphs.add(element);
      const midi = effectivePitch(visible.notes.get(span)?.key ?? "", head);
      heads.push({ key: written.key, head, element, copy: registration.copy,
        voice: written.voice, onset: Math.min(...[written.note.currentTrackWholeNotes].flat() as number[]),
        description: visibleNoteDescription(item, renderedPitches[order], midi === undefined ? midi : midi + labelShift),
      });
    }
  }
  if (seen.size !== [...projection.values()].filter(event => !event.note?.rest).length) return fail();
  return heads;
}

