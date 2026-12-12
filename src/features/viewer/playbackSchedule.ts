import type abcjs from 'abcjs';
import { closeTrackingTime as close, unsupportedTracking as fail, readWrittenScore, spanOf, validateWrittenProjection, TRACKING_UNSUPPORTED } from './playbackTracking';
import type { Attack, Segment, CapturedTrackingSequence, WrittenScore, TrackingSchedule, TrackingInterval, TrackingSelection } from './playbackTracking';

type TimedSegment = { start: number; end: number };

/** abcjs preProcess advances each voice in integer millionths of a whole note
 * by rounding each written duration separately, including rests and repeats.
 * The requested tempo scales durations before rounding. */
function openingTempoClock(written: WrittenScore, qpm: number | undefined) {
  if (!written.openingTempo) return undefined;
  if (!qpm || !Number.isInteger(qpm) || qpm < 1) return fail('opening-tempo-request');
  const factor = qpm / written.openingTempo;
  const positions = new Map<string, Map<number, TimedSegment>>();
  for (const [name, voice] of written.voices) {
    const occurrences = voice.flatMap(e => e.note ? ([e.note.currentTrackWholeNotes].flat() as number[])
      .map(start => ({event:e,start,duration:e.effectiveDuration!})) : []).sort((a,b) => a.start-b.start);
    let ticks=0, previous=0;
    const begin=occurrences[0]?.start;
    if (begin>0 && written.sparseOverlay && name.endsWith('o')) {
      const parent=written.voices.get(name.slice(0,-1))?.find(e=>e.note && [e.note.currentTrackWholeNotes].flat().includes(begin));
      const anchor=parent && positions.get(parent.key)?.get(begin);
      if(!anchor)return fail('unowned-overlay-clock');
      ticks=Math.round(anchor.start*1e6);previous=begin;
    }
    for (const o of occurrences) {
      if (!close(o.start,previous)) return fail('discontinuous-opening-tempo-voice');
      const start=ticks/1e6;
      ticks+=Math.round(o.duration*factor*1e6);
      const byTime=positions.get(o.event.key) ?? new Map<number,TimedSegment>();
      if (byTime.has(o.start)) return fail('ambiguous-opening-tempo-event');
      byTime.set(o.start,{start,end:ticks/1e6}); positions.set(o.event.key,byTime);
      previous=o.start+o.duration;
    }
  }
  return {factor,segment(s: Segment) {
    const time=positions.get(s.key)?.get(s.start);
    return time ?? fail('unowned-opening-tempo-event');
  }};
}

export function buildTrackingSchedule(canonical: WrittenScore, capture: CapturedTrackingSequence, secondsPerWhole: number, transpose: number, qpm?: number): TrackingSchedule {
  if (!Number.isFinite(secondsPerWhole) || secondsPerWhole <= 0 || !Number.isInteger(transpose)) return fail();
  const source = capture.source === canonical.abc ? canonical : readWrittenScore(capture.source, canonical.previewTuplets), projection = validateWrittenProjection(canonical, source);
  const intervals: TrackingInterval[] = [], starts = new Map<string, number>();
  if (capture.before.length !== capture.after.length) return fail();
  const clock = openingTempoClock(source,qpm);
  const scaled = new Map<Attack,TimedSegment>();
  if (clock) for (const attack of source.attacks) {
    const start=clock.segment(attack.segments[0]).start;
    const duration=Math.round((attack.end-attack.start)*clock.factor*1e6)/1e6;
    // create-note-map applies articulation only after duration scaling.
    scaled.set(attack,{start,end:start+duration-Math.min(attack.articulationGap,duration*2/3)});
  }
  const seen = new Set<Attack>();
  capture.before.forEach((track, trackIndex) => {
    if (track.length !== capture.after[trackIndex].length) return fail();
    track.forEach((before, index) => {
      const after = capture.after[trackIndex][index];
      if (before.startChar !== after.startChar || before.endChar !== after.endChar || before.pitch !== after.pitch || before.instrument !== after.instrument || before.style !== after.style || before.cents !== after.cents ||
          !Number.isFinite(after.start) || !Number.isFinite(after.end) || after.start < 0 || after.end <= after.start) return fail();
      const ornament=before.style==='grace', next=track[index+1];
      if(ornament&&(!next||before.startChar!==undefined||before.endChar!==undefined||next.style==='grace'||
        !close(before.end,next.start)||before.instrument!==next.instrument))return fail('unowned-grace-callback');
      const span=spanOf(ornament?next:before);
      const attacks = source.attacks.filter(a => (ornament?a.ornament?.track===trackIndex&&a.ornament.parent===span:!a.ornament&&a.span===span) && a.pitch + transpose === before.pitch && close(scaled.get(a)?.start ?? a.start, before.start) && close(scaled.get(a)?.end ?? a.soundEnd, before.end));
      let attack=attacks[0];
      if (attacks.length===2 && attacks.every((a,i)=>a.unison?.track===trackIndex && a.unison.slot===i)) {
        const slot=seen.has(attack)?1:0, sibling=track[slot?index-1:index+1];
        if (!sibling || ['startChar','endChar','pitch','start','end','instrument','volume','style','cents'].some(k =>
            sibling[k as keyof typeof sibling]!==before[k as keyof typeof before])) return fail('ambiguous-synth-unison');
        attack=attacks[slot];
      } else if (attacks.length!==1 || attack.unison) return fail('synth-occurrence');
      if (seen.has(attack)) return fail('synth-occurrence');
      seen.add(attack);
      if (after.volume <= 0) return;
      // A hold can land between two heads of one continuous attack. Use the
      // actual, source-validated clock returned by the synth edit, and verify
      // both ends against this callback before using it for internal boundaries.
      const changedTie = attack.segments.length > 1 && !close(after.end - after.start, before.end - before.start);
      const warp = changedTie && canonical.previewTuplets && !clock ? capture.fermataTime : undefined;
      if (changedTie && (!warp || !close(warp(attack.start),after.start) ||
          !close(warp(attack.end) - (attack.end - attack.soundEnd),after.end))) return fail('fermata-inside-tied-attack');
      for (const [segmentIndex, segment] of attack.segments.entries()) {
        const written = [...source.notes.values()].find(event => event.key === segment.key);
        const key = written && projection.get(written.span)?.key;
        if (!key) return fail();
        const part = clock?.segment(segment) ?? segment;
        const origin = clock ? before.start : attack.start;
        const start = (warp ? warp(part.start) : after.start + (part.start - origin)) * secondsPerWhole;
        const end = (segmentIndex === attack.segments.length - 1 ? after.end : warp ? warp(part.end) : after.start + (part.end - origin)) * secondsPerWhole;
        intervals.push(Object.freeze({ key, head: segment.head, start, end }));
        starts.set(key, Math.min(starts.get(key) ?? Infinity, start));
      }
    });
  });
  if (seen.size !== source.attacks.length) return fail();
  return Object.freeze({ intervals: Object.freeze(intervals), starts: Object.freeze(Object.fromEntries(starts)) });
}

/** Read the conversion used by this installed ABCJS release, not a guessed beat size. */
type PlaybackBuffer = Pick<abcjs.MidiBuffer, 'getIsRunning' | 'seek'>;
export function synthSecondsPerWhole(synth: PlaybackBuffer): number {
  const runtime = synth as PlaybackBuffer & { millisecondsPerMeasure?: number; meterSize?: number };
  const seconds = (runtime.millisecondsPerMeasure ?? NaN) / 1000 / (runtime.meterSize ?? NaN);
  if (!Number.isFinite(seconds) || seconds <= 0) return fail();
  return seconds;
}

/** Called only by Play, after prime, with the pre-loading selection snapshot. */
export function prepareTrackedStart({ synth, capture, written, source, song, transpose, qpm, selection, controller }: {
  synth: PlaybackBuffer; capture?: CapturedTrackingSequence; written?: WrittenScore;
  source: string; song: string; transpose: number; qpm?: number; selection?: TrackingSelection;
  controller: { setNotice: (message: string) => void; clearSelection: (message?: string) => void };
}): TrackingSchedule | undefined {
  const invalid = (): never => {
    controller.clearSelection('The selected start was cleared because it could not be matched safely.');
    throw new Error('The selected note could not be matched safely. Press Play again to start from the beginning.');
  };
  let schedule: TrackingSchedule;
  try {
    if (!capture) return fail();
    const seconds = synthSecondsPerWhole(synth);
    schedule = buildTrackingSchedule(written ?? readWrittenScore(source), capture, seconds, transpose, qpm);
    if (written?.visibleTies) schedule = written.visibleTies(schedule, seconds);
  } catch {
    controller.setNotice(TRACKING_UNSUPPORTED);
    if (selection) return invalid();
    return undefined;
  }
  if (selection) {
    const seconds = schedule.starts[selection.key];
    if (selection.song !== song || seconds === undefined || synth.getIsRunning()) return invalid();
    // The sole seek site: the new buffer is primed but still stopped.
    synth.seek(seconds, 'seconds');
  }
  return schedule;
}
