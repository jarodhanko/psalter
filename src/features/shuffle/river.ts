/** Listening-only texture for four single-line voices ordered SATB.
 * Called on prepared ABCJS tracks before the built-in sustain pass.
 * Return false (leave as written) outside the supported shape. */
import type abcjs from 'abcjs';
import { sustainPiano } from '../viewer/pianoReleaseSustain';
type Note = abcjs.NoteMapTrackItem;

export type ShuffleStyle = 'written' | 'river' | 'chordal';

export function arrangeShuffle(tracks: abcjs.NoteMapTrack[], beat: number, bar: number,
  measureMs: number) {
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

/** Chordal scores often combine several parts on one track, with brief
 * divisi on other tracks. Add a quiet rocking left hand underneath the
 * sounding chord instead of guessing which written voice to move. */
export function arrangeChordal(tracks: abcjs.NoteMapTrack[], beat: number, bar: number, measureMs: number, tune?: abcjs.TuneObject, tempo = 100) {
  const lines = tracks.map(t => t.filter(n => n.volume > 0)).filter(t => t.length)
  const notes = lines.flat().sort((a,b) => a.start - b.start)
  const eps = .0011
  if (lines.length < 2 || lines.length > 5 || notes.length > 12000 ||
    ![.125,.25,.375,.5,.75].includes(beat) || !Number.isInteger(bar / beat) ||
    bar < beat || bar > 12 * beat || !Number.isFinite(measureMs) || measureMs <= 0 ||
    notes.some(n => !Number.isFinite(n.volume) || n.volume > 127 || n.instrument !== 'acoustic_grand_piano' || !Number.isInteger(n.pitch) ||
      n.pitch < 21 || n.pitch > 108 || !(n.start >= 0 && n.end > n.start && n.end <= 1800 * beat))) return false

  // ABCJS scales prepared event times for an inline Q: at the opening.
  // Follow that clock, never retime the score. Decline multiple inline rates.
  let scale = 1
  if (tune) {
    const rates = new Set<number>()
    for (const line of tune.lines) for (const staff of line.staff ?? []) for (const voice of staff.voices ?? []) {
      for (const item of voice) if (item.el_type === 'tempo' && item.bpm) {
        rates.add(item.bpm * (item.duration?.[0] ?? .25) / beat)
      }
    }
    if (rates.size > 1) return false
    if (rates.size) scale = tempo / [...rates][0]
    if (!(scale >= .25 && scale <= 4)) return false
  }
  const pulse = beat * scale, divisions = beat === .375 || beat === .75 ? 3 : 2
  const step = pulse / divisions
  // Tempo changes can put prepared notes on a different clock. Do not
  // superimpose a steady pulse unless most attacks agree with that grid.
  if (notes.filter(n => Math.abs(n.start - Math.round(n.start / step) * step) <= eps).length < notes.length * 2 / 3) return false
  const end = Math.max(...notes.map(n => n.end))
  const fill: Note[] = []
  let active: Note[] = [], next = 0
  // Leave the final beat free. Double the written bass down an octave on
  // alternate beats; answer between attacks with a rising/falling inner tone.
  for (let i = 0; i * step < end - pulse - eps; i++) {
    const at = i * step
    while (next < notes.length && notes[next].start <= at + eps) active.push(notes[next++])
    active = active.filter(n => n.end > at + eps)
    if (active.length > 8) return false
    if (active.length < 2) continue
    const pitches = active.map(n => n.pitch)
    const low = Math.min(...pitches), high = Math.max(...pitches)
    const stop = Math.min(at + step, notes[next]?.start ?? end, ...active.map(n => n.end))
    if (stop - at < step * .48 || high - low < 7) continue
    const anchor = i % (divisions * 2) === 0
    let pitch = low - 12
    if (anchor) {
      if (pitch < 32 || pitch > 50) continue
    } else {
      if (active.some(n => n.start >= at - eps)) continue
      const target = i % 4 === 1 ? 49 : 57
      const choices = pitches.flatMap(p => [p - 12, p, p + 12]).filter(p =>
        p >= Math.max(43, low) && p <= Math.min(high - 4, 64) &&
        p !== fill.at(-1)?.pitch && pitches.every(q => Math.abs(q-p) !== 1))
      if (!choices.length) continue
      pitch = choices.sort((a,b) => Math.abs(a-target) - Math.abs(b-target))[0]
    }
    fill.push({ ...active[0], pitch, start: at, end: stop, volume: Math.round(Math.min(100, active[0].volume) * (anchor ? .51 : .69)) })
  }
  if (fill.length < Math.max(6, end / pulse * .35)) return false
  tracks.push(fill)
  return true
}

export function arrangeShuffleNotes(tracks: abcjs.NoteMapTrack[], tune: abcjs.TuneObject,
  measureMs: number, requested: Exclude<ShuffleStyle, 'written'>, tempo: number) {
  const beat = tune.getBeatLength(), bar = tune.getBarLength();
  return requested === 'river' && arrangeShuffle(tracks, beat, bar, measureMs) ? 'River'
    : arrangeChordal(tracks, beat, bar, measureMs, tune, tempo) ? 'Chordal' : 'As written';
}

export function arrangeShufflePiano(tracks: abcjs.NoteMapTrack[], tune: abcjs.TuneObject,
  measureMs: number, requested: Exclude<ShuffleStyle, 'written'> = 'river', tempo = 100) {
  const style = arrangeShuffleNotes(tracks, tune, measureMs, requested, tempo);
  sustainPiano(tracks, tune, 3, measureMs);
  return style;
}
