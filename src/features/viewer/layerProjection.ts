import { readWrittenScore, validateWrittenProjection, unsupportedTracking as fail } from './playbackTracking';
import type { WrittenScore, WrittenEvent } from './playbackTracking';
/** Reconstruct the Standard supplement's own staves without altering a music token. */
function separateSourceLayerStaves(source:string):string {
  const rows=source.match(/^%%score[^\r\n]*$/gm);
  if(rows?.length!==1)throw new Error('Unexpected accompaniment staves.');
  const ids:string[]=[];
  const line=rows[0].replace(/\([^()]+\)/g,group=>group.replace(/\s+(SOURCE[A-Z0-9]+)/g,(_s,id:string)=>{
    if(ids.includes(id))throw new Error('Repeated accompaniment voice.');ids.push(id);return '';
  }));
  return source.replace(rows[0],line+ids.map(id=>' ('+id+')').join(''));
}

export function bindLayerSources(canonical:WrittenScore, shown:WrittenScore, song:string, steps:number, learner:boolean) {
  if(song==='psalter319')return bindSilentSingers(canonical,shown,steps,learner);
  const separate=separateSourceLayerStaves(shown.abc);
  const played=readWrittenScore(separate,true), proof=validateWrittenProjection(canonical,played,{steps,learner});
  const result=new Map<string,WrittenEvent>();
  const line=/^%%score[^\r\n]*$/m, from=line.exec(shown.abc)!, to=line.exec(separate)!;
  if(!from||!to||from.index!==to.index)return fail('layer-score-header');
  const change=to[0].length-from[0].length;
  for(const [voice,events]of shown.voices){
    const other=played.voices.get(voice);
    if(!other||other.length!==events.length)return fail('layer-event-count');
    for(const [i,entry] of events.entries()){
      const original=other[i];if(!entry.note)continue;
      const [a,b]=entry.span.split(':').map(Number);
      if(a<from.index+from[0].length || original.span!==String(a+change)+':'+(b+change) ||
        shown.abc.slice(a,b)!==separate.slice(a+change,b+change))return fail('layer-source-identity');
      const n=proof.get(original.span);if(!n)return fail('layer-performance-identity');result.set(entry.span,n);
    }
  }
  return result;
}

function bindSilentSingers(canonical:WrittenScore,shown:WrittenScore,steps:number,learner:boolean){
  const voices=new Map(shown.voices),cue=voices.get('SOURCE319SMALL');voices.delete('SOURCE319SMALL');
  if(!cue)return fail('no-bass-accompaniment');
  const result=validateWrittenProjection(canonical,{...shown,voices},{steps,learner});
  const owners=['B1','B2'].map(v=>shown.voices.get(v)?.filter(e=>e.note));
  const attacks=(score:WrittenScore,e:WrittenEvent)=>score.attacks.filter(a=>a.segments.some(s=>s.key===e.key)).map(a=>[a.pitch,a.start,a.end,a.soundEnd]);
  let count=0;
  for(const e of cue){
    if(!e.note)continue;
    if(e.note.rest){result.set(e.span,e);continue;}
    const expected=attacks(shown,e);if(expected.length!==1)return fail('unowned-bass-cue');
    const counterparts=owners.map(lane=>lane?.filter(n=>n.note && n.note.currentTrackWholeNotes===e.note!.currentTrackWholeNotes&&
      n.note.pitches?.length===1&&n.note.pitches[0].pitch===e.note!.pitches?.[0].pitch&&n.effectiveDuration===e.effectiveDuration&&
      JSON.stringify(attacks(shown,n))===JSON.stringify(expected)));
    if(counterparts.some(lane=>lane?.length!==1))return fail('bass-cue-ownership');
    const principal=result.get(counterparts[1]![0].span);if(!principal)return fail('bass-cue-clock');
    result.set(e.span,principal);count++;
  }
  if(count!==8)return fail('bass-cue-count');
  return result;
}

