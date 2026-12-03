import type abcjs from 'abcjs';
import type { WrittenEvent, WrittenNote } from './playbackTracking';

/** abcjs reports the ornament and following principal as one textual event,
 * but the grace token itself is an unambiguous literal inside its braces. */
export function sourceGrace(abc: string, parent: WrittenEvent, fail: (s: string) => never) {
  const note=parent.note!, graces=note.gracenotes, midi=note.midiGraceNotePitches;
  const starts=[note.currentTrackWholeNotes].flat();
  const [left,right]=parent.span.split(':').map(Number);
  const text=abc.slice(left,right), m=/^\s*\{(\/?)([=_^]?[A-Ga-g][,']*)(\d*)\}(?=\s*[=_^]?[A-Ga-g])/.exec(text);
  if(!m || graces?.length!==1 || midi?.length!==1 || starts.length!==1 ||
    note.pitches?.length!==1 || note.pitches[0].startTie || note.pitches[0].endTie || note.startTriplet ||
    note.endTriplet || note.rest) return fail('grace-note');
  const g=graces[0], sound=midi[0], at=left+text.indexOf('{')+1+m[1].length;
  if(g.name!==m[2] || !!g.acciaccatura!==!!m[1] || !Number.isFinite(g.pitch) || !Number.isInteger(sound.pitch) ||
    sound.cents || sound.durationInMeasures!==note.duration/2 || !Number.isFinite(sound.volume) || !Number.isFinite(g.duration))return fail('grace-note');
  const end=at+m[2].length+m[3].length,span=at+':'+end;
  const written={el_type:'note',startChar:at,endChar:end,duration:sound.durationInMeasures,
    pitches:[{pitch:g.pitch,accidental:g.accidental,name:g.name}],currentTrackWholeNotes:starts[0]} as WrittenNote;
  return {key:parent.voice+'@'+span,span,voice:parent.voice,note:written,effectiveDuration:written.duration,
    signature:JSON.stringify(['grace',g.pitch,g.accidental,g.duration,!!g.acciaccatura,sound.durationInMeasures,starts[0]]),
    graceMidi:sound.pitch,stroke:!!m[1]} satisfies WrittenEvent;
}

