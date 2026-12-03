import { hasPsalter433OpeningSource, matchesPsalter433Text } from './psalter433OpeningSource';
import { addLearnerAccidentals } from './learnerAccidentals';
import { bindVisibleHeads, validateWrittenProjection, closeTrackingTime as close, readWrittenScore, unsupportedTracking as reject } from './playbackTracking';
import type { NativeRegistration, TrackingSchedule, WrittenEvent, WrittenScore } from './playbackTracking';

// Standard's seven reduced lyric scores without T1. The original arrangement and
// each displayed ABC are checked before examining a single substituted tie.
const sources: Readonly<Record<number, bigint>> = {
  881:0x27b11e18276680afn, 943:0x827214bd9dda7690n, 1370:0x9c342304a1890d41n,
  1012:0x765fa4d9868ed1ben, 1577:0x7712042e7bac4a0cn, 1614:0xadbfa85404be1345n, 2056:0x8c708dcba8006ba4n,
};
// Captured from the viewer's original learner projection, all fifteen part
// combinations with and without score lyrics. Any different spelling or edit
// needs a new source witness and a fresh performed-pitch comparison.
const learnerSources: readonly (readonly [number, bigint])[] = [
  [885, 0xab8e823572991a8fn], [922, 0xa4e5357149d2fb7cn], [1352, 0xe4e5f5ed8e23d7e7n],
  [1007, 0xbcc62547fc5e89e0n], [1436, 0x687473c66152f70fn], [1473, 0xff95a8fb96193f02n],
  [1903, 0xca1f11425a3f251fn], [1064, 0xb7f906bba3e19af2n], [1632, 0x36724af695d0448fn],
  [1669, 0x6bfdfc8f155b69aen], [2099, 0x1d37b7e6c1878f9n], [1728, 0x9acdd3d926c265efn],
  [2173, 0x9c439734ceed2dbdn], [2210, 0x84d336fe7b11fc30n], [2639, 0x6e78adabd4847885n],
  [885, 0xab8e823572991a8fn], [922, 0xa4e5357149d2fb7cn], [1352, 0xe4e5f5ed8e23d7e7n],
  [1007, 0xbcc62547fc5e89e0n], [1436, 0x687473c66152f70fn], [1473, 0xff95a8fb96193f02n],
  [1903, 0xca1f11425a3f251fn], [1064, 0xb7f906bba3e19af2n], [1632, 0x36724af695d0448fn],
  [1669, 0x6bfdfc8f155b69aen], [2099, 0x1d37b7e6c1878f9n], [1728, 0x9acdd3d926c265efn],
  [2173, 0x9c439734ceed2dbdn], [2210, 0x84d336fe7b11fc30n], [2639, 0x6e78adabd4847885n],
];
type Part = { key: string; offset: number };
type Split = { parts: Part[]; soundingLength: number };
const requireProof = (ok: unknown) => { if (!ok) reject('unproved-433-lyric-tie'); };
function onset(event: WrittenEvent) {
  const at = event.note?.currentTrackWholeNotes;
  if (typeof at !== 'number' || !Number.isFinite(at)) return reject('ambiguous-433-lyric-tie');
  return at;
}

export function provePsalter433Parts(written: WrittenScore, source: string) {
  const witness = sources[source.length];
  const normal = witness && matchesPsalter433Text(source, [source.length, witness]);
  const learner = !normal && learnerSources.some(value => matchesPsalter433Text(source, value));
  if ((!normal && !learner) || !hasPsalter433OpeningSource(written.abc)) return;
  const printed = readWrittenScore(source, true);
  const reference = learner ? readWrittenScore(addLearnerAccidentals(written.abc), true) : written;
  const originalEvents = learner ? validateWrittenProjection(written, reference, { steps: 0, learner: true }) : undefined;
  const owners = new Map<string, string>(), visibleKeys = new Map<string, string>(), splits = new Map<string, Split>();
  const sourceSegments = new Map(written.attacks.flatMap(attack => attack.segments.map((seg,i) =>
    [seg.key, {start:seg.start, end:i===attack.segments.length-1 ? attack.soundEnd : seg.end}] as const)));
  for (const [voice, events] of printed.voices) {
    const original = reference.voices.get(voice);
    if (!original || (!learner && voice === 'T1')) return reject('unowned-433-part');
    let index = 0;
    for (const event of original) {
      const key = event.note && originalEvents ? originalEvents.get(event.span)?.key : event.key;
      if (!key) return reject('unowned-433-learner-note');
      const first = events[index];
      requireProof(first);
      if (first.signature === event.signature) {
        owners.set(first.key,key); visibleKeys.set(first.key,key); index++; continue;
      }
      const pitch = event.note?.pitches?.[0], duration = event.effectiveDuration;
      if (!pitch || !duration || event.note!.pitches!.length!==1 || event.note!.startTriplet || event.note!.endTriplet || (event.note as { decoration?:string[] }).decoration?.some(mark=>mark.includes('fermata'))) return reject('unsupported-433-subdivision');
      const start=onset(event), parts:Part[]=[];
      let elapsed=0;
      while (elapsed < duration-0.000003) {
        const part=events[index++], note=part?.note, glyph=note?.pitches?.[0], length=part?.effectiveDuration;
        if (!part || !glyph || !length || note!.pitches!.length!==1 || note!.rest || note!.startTriplet || note!.endTriplet) return reject('invalid-433-subdivision');
        const final=close(elapsed+length,duration);
        requireProof(glyph.pitch===pitch.pitch && glyph.accidental===pitch.accidental && close(onset(part),start+elapsed) &&
          !!glyph.endTie===(parts.length>0 || !!pitch.endTie) && !!glyph.startTie===(!final || !!pitch.startTie) && elapsed+length <= duration+0.000003);
        const child = key+'+'+parts.length;
        owners.set(part.key,key); visibleKeys.set(part.key,child);parts.push({key:child,offset:elapsed});elapsed+=length;
      }
      const sounded=sourceSegments.get(key);
      if (!sounded || !close(sounded.start,start) || parts.length<2 || !close(elapsed,duration)) return reject('unowned-433-subdivision');
      splits.set(key,{parts,soundingLength:sounded.end-sounded.start});
    }
    requireProof(index===events.length);
  }
  // A split for a sung syllable must never add an attack. Match the complete
  // sounding attack, including articulation and all constituent source heads.
  const expected=written.attacks.filter(a=>printed.voices.has(written.notes.get(a.span)!.voice));
  const visited=new Set<typeof expected[number]>();
  for(const attack of printed.attacks){
    const owner=owners.get(attack.segments[0].key);
    const matches=expected.filter(a=>a.segments[0].key===owner && a.pitch===attack.pitch && close(a.start,attack.start) && close(a.end,attack.end) && close(a.soundEnd,attack.soundEnd));
    requireProof(matches.length===1 && !visited.has(matches[0]));
    const mapped=attack.segments.map(s=>owners.get(s.key)).filter((k,i,keys)=>i===0 || k!==keys[i-1]);
    requireProof(mapped.length===matches[0].segments.length && mapped.every((key,i)=>key===matches[0].segments[i].key));
    visited.add(matches[0]);
  }
  requireProof(visited.size===expected.length && (learner || splits.size>0));
  function schedule(native: TrackingSchedule, secondsPerWhole: number): TrackingSchedule {
    if (!splits.size) return native;
    const starts={...native.starts}, seen=new Set<string>();
    const intervals=native.intervals.flatMap(interval=>{
      const split=splits.get(interval.key);
      if(!split)return [interval];
      // The native post-fermata callback remains authoritative. Only subdivide
      // an unchanged duration, and preserve its actual release and start offset.
      requireProof(!seen.has(interval.key) && interval.head===0 && close(interval.end-interval.start,split.soundingLength*secondsPerWhole));
      seen.add(interval.key);
      return split.parts.map(({key,offset},i)=>{
        const start=interval.start+offset*secondsPerWhole;
        const end=i+1===split.parts.length?interval.end:interval.start+split.parts[i+1].offset*secondsPerWhole;
        requireProof(end>start);starts[key]=start;
        return {key,head:interval.head,start,end};
      });
    });
    requireProof(seen.size===splits.size);
    return {starts,intervals};
  }
  return {printed,visibleKeys,schedule};
}

export function bindPsalter433Parts(written: WrittenScore, registration: NativeRegistration) {
  const proof=provePsalter433Parts(written,registration.source);
  if(!proof)return;
  const heads=bindVisibleHeads(proof.printed,registration).map(head=>{
    const key=proof.visibleKeys.get(head.key);
    if(!key)return reject('unbound-433-head');
    return {...head,key};
  });
  return {heads,schedule:proof.schedule};
}

