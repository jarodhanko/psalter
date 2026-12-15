/** Listening-only texture for four single-line voices ordered SATB.
 * Called on prepared ABCJS tracks before the built-in sustain pass.
 * Return false (leave as written) outside the supported shape. */
import type abcjs from 'abcjs';
import { sustainPiano } from '../viewer/pianoReleaseSustain';
type Note = abcjs.NoteMapTrackItem;

export type ShuffleStyle = 'written' | 'river' | 'chapel' | 'lilt';

export function arrangeShuffle(tracks: abcjs.NoteMapTrack[], beat: number, bar: number,
  style: Exclude<ShuffleStyle, 'written'>, measureMs: number) {
  const voices = tracks.filter(t=>t.some(n=>n.volume>0)).map(t=>t.filter(n=>n.volume>0))
  // ABCJS overlaps some adjacent notes by 1/1000 of a whole note.
  const eps=.0011
  if (![.125,.25,.5,.375,.75].includes(beat) || !Number.isFinite(bar) || bar < beat || bar / beat > 12 || Math.abs(Math.round(bar / beat) - bar / beat) > eps || voices.length!==4 || voices.some(t=>t.some((n,i)=>
    n.instrument!=='acoustic_grand_piano'||n.end<=n.start || (i && t[i-1].end>n.start+eps)))) return false
  const [top,alto,tenor,bass]=voices, notes=voices.flat()
  const end=notes.reduce((last,n)=>Math.max(last,n.end),0)
  if (!Number.isFinite(measureMs) || measureMs <= 0 || !Number.isFinite(end) || end / beat > 1800) return false
  const step=beat/(beat===.375 || beat===.75?3:2)
  const phase=(t: number)=>((t-end)%bar+bar+eps)%bar
  const count=Math.round(bar/step)
  const attack=(x: Note,t: number)=>Math.abs(x.start-t)<eps
  const active=(line: Note[],t: number)=>line.find(n=>n.start<=t+eps && n.end>t+eps)
  const vol=(n: Note,v: number)=>Math.max(1,Math.min(127,Math.round(n.volume*v*1.22)))
  const scale=(n: Note, v: number)=>Math.max(1, Math.min(127, Math.round(n.volume*v)));
  const secondsPerWhole=measureMs / bar / 1000;
  if (style==='chapel') {
    // Bass and soprano establish time. Roll inner chord tones in from low to high.
    for (const n of top) n.volume=scale(n,1.16);
    for (const n of bass) n.volume=scale(n,1.07);
    for (const [line,delay] of [[alto,.049],[tenor,.025]] as const) {
      for (const n of line) {
        const m=active(top,n.start), b=active(bass,n.start);
        const rolled=!!m && !!b && attack(m,n.start) && attack(b,n.start) && n.end-n.start>=beat*.65;
        if (rolled && [m,b].some(x=>x.pitch===n.pitch && x.end>=n.end-eps)) n.volume=0;
        else {
          n.volume=scale(n,rolled?.8:.9);
          if (rolled) n.start+=Math.min(delay/secondsPerWhole, (n.end-n.start)*.18);
        }
      }
    }
    return true;
  }
  if (style==='lilt') {
    // Leave downbeats grounded; answer on the second subdivision of each beat
    // with two compact chord tones. Don't punctuate rests, fast melody or the close.
    const fill: Note[]=[];
    for(let k=Math.floor((end+eps)/beat); k>0; k--){
      const t=end-k*beat+step;
      const m=active(top,t), b=active(bass,t), a=active(alto,t), h=active(tenor,t);
      if (!m || !b || !a || !h || attack(m,t) || t<eps || end-t<beat*1.2) continue;
      const stop=Math.min(m.end,b.end,a.end,h.end,t+step*.7);
      if (stop-t<step*.42) continue;
      const choices=[...new Set([a,h].map(n=>n.pitch))].filter(p=>p<m.pitch && p>b.pitch && ![a,h].some(x=>x.pitch===p&&attack(x,t)));
      for(const pitch of choices) fill.push({...h,pitch,start:t,end:stop,volume:scale(m,.58)});
    }
    for(const n of top) n.volume=scale(n,1.23);
    for(const n of bass) n.volume=scale(n,1.01+(phase(n.start)<2*eps?.1:0));
    for(const n of alto) n.volume=scale(n,.75);
    for(const n of tenor) n.volume=scale(n,.65);
    if(fill.length) tracks.push(fill);
    return true;
  }
  const gain=new Map<Note, number>(), fill: Note[] = [], cuts: [Note, number][] = []
  // Hold a common left-hand bass through repetitions; rearticulate on bar lines.
  let last: Note | undefined, originalPitch: number | undefined
  for (const n of bass) {
    const down=phase(n.start)<2*eps
    if (last && !down && n.pitch===originalPitch && Math.abs(last.end-n.start)<eps) {
      last.end=n.end; n.volume=0; continue
    }
    last=n; originalPitch=n.pitch
    if(n.pitch>=46 && (down || n.end-n.start>step*1.6)) n.pitch-=12
    gain.set(n,down?.86:.73)
  }
  const bottom=bass.filter(n=>n.volume)
  for(const n of top){
    const lift=Math.max(-.09,Math.min(.09,(n.pitch-67)*.014))
    gain.set(n,1.04+lift+(phase(n.start)<2*eps?.08:0))
  }
  for (const line of [alto,tenor]) for(const n of line){
    const m=active(top,n.start), b=active(bottom,n.start)
    const unison=[m,b,line===tenor?active(alto,n.start):null].some(x=>x?.pitch===n.pitch && x.end>=n.end-eps)
    gain.set(n,unison?0:line===alto?.64:.54)
  }
  // Weave a second, more distant line through currently sounding pitch classes.
  // The arch starts low, rises under the tune, then falls away before the bar.
  let prev: number | undefined
  for(let k=Math.floor((end+eps)/step);k>0;k--){
    const t=Math.max(0,end-k*step), i=(count-k%count)%count
    const m=active(top,t), b=active(bottom,t), a=active(alto,t), h=active(tenor,t)
    if (!m || !b || !a || !h || !i || (k<3 && !attack(m,t))) continue
    const busy=attack(m,t)
    if (busy && (i%2===0 || m.end-t<1.25*step)) continue
    const classes=new Set([m,b,a,h].map(x=>x.pitch%12))
    const low=Math.max(41,b.pitch+5), high=Math.min(70,m.pitch-3)
    const target=low+(high-low)*(.14+.82*Math.sin(Math.PI*(i-1)/(count-1)))
    const choices: number[]=[]
    for(let p=low;p<=high;p++){
      if(!classes.has(p%12) || p===prev || [a,h].some(x=>x.pitch===p && attack(x,t)))continue
      if([a,h].some(x=>Math.abs(x.pitch-p)===1)) continue
      choices.push(p)
    }
    if (!choices.length) continue
    const weight=(p: number)=>Math.abs(p-target)+(prev?Math.max(0,Math.abs(p-prev)-8)*.8:0)
    const pitch=choices.sort((p,q)=>weight(p)-weight(q))[0]
    const stop=Math.min(m.end,b.end,a.end,h.end,t+step*1.55)
    if(stop-t<step*.6 || [a,h].some(x=>x.pitch===pitch && t-x.start<=eps))continue
    for(const x of [a,h]) if(x.pitch===pitch && x.end>t) {
      // end a held inner note just ahead of its reattack, after all lookups
      cuts.push([x,t])
    }
    fill.push({...h,pitch,start:t,end:stop,volume:vol(m,busy?.4:.68)})
    prev=pitch
  }
  for(const [n,v] of gain)n.volume=v?vol(n,v):0
  for(const [n,t] of cuts) n.end=Math.min(n.end,t)
  if (fill.length) tracks.push(fill)
  return true
}

export function arrangeShufflePiano(tracks: abcjs.NoteMapTrack[], tune: abcjs.TuneObject,
  style: Exclude<ShuffleStyle, 'written'>, measureMs: number) {
  arrangeShuffle(tracks, tune.getBeatLength(), tune.getBarLength(), style, measureMs);
  sustainPiano(tracks, tune, 3, measureMs);
}
