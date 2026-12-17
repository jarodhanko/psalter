import {bindLayerSources} from './layerProjection';
import { readWrittenScore, validateWrittenProjection, effectiveNotePitches, visibleNoteDescription, closeTrackingTime as close, unsupportedTracking as fail } from './playbackTracking';
import type { DirectScoreModel, VisibleHead, WrittenScore, DirectRegistration as DirectRender } from './playbackTracking';

type DirectIdentity = Omit<VisibleHead, 'element' | 'copy'>;
const directModels = new WeakMap<DirectScoreModel, { canonical: WrittenScore; source: string; heads: DirectIdentity[] }>();

export function bindDirectHeads(canonical: WrittenScore, render: DirectRender): VisibleHead[] {
  let proof = directModels.get(render.model);
  if (!proof || proof.canonical !== canonical || proof.source !== render.source) {
    const projected = readWrittenScore(render.source, canonical.previewTuplets);
    const projection = render.layerSong ? bindLayerSources(canonical,projected,render.layerSong,render.steps??0,!!render.learner) : validateWrittenProjection(canonical, projected, {steps:render.steps ?? 0, learner:!!render.learner});
    const effectivePitch = effectiveNotePitches(projected);
    const heads: DirectIdentity[] = [], voices = new Set<string>();
    for (const [voice, model] of render.model) {
      const overlay=voice.endsWith('o'),labelVoice=overlay?voice.slice(0,-1):voice.startsWith('SOURCE')?
        (voice.endsWith('UPPER')?'Upper accompaniment':voice.endsWith('LOWER')?'Lower accompaniment':'Accompaniment'):undefined;
      const events = projected.voices.get(voice)?.filter(e => e.note);
      if (!events || model.length !== events.length || voices.has(voice)) return fail();
      voices.add(voice);
      for (const [ordinal, [start, end, duration, pitches, grace]] of model.entries()) {
        const event = events[ordinal], note = event.note!, original = projection.get(event.span);
        const [left, right] = event.span.split(':').map(Number);
        if (!original?.note || !Number.isInteger(start) || !Number.isInteger(end) ||
            start < left || start >= right || end <= start || end > right ||
            !close(duration / 1536, event.effectiveDuration ?? NaN)) return fail();
        if(grace || event.grace){
          const g=event.grace,owned=g&&projection.get(g.span);
          if(!g?.note||!owned?.note||!grace || g.span!==grace[0]+':'+grace[1] || g.note.pitches?.[0].pitch!==grace[2] || g.stroke!==grace[3])return fail('unverified-grace-glyph');
          heads.push({key:owned.key,head:0,individual:true,voice,onset:Number(owned.note.currentTrackWholeNotes),
            description:'grace note, '+visibleNoteDescription(g.note,g.note.pitches[0],effectivePitch(g.key,0))});
        }
        const written = note.pitches ?? [];
        if (pitches.length !== written.length) return fail();
        const remaining=written.map((p,i)=>({pitch:p.pitch,head:i}));
        for (const pitch of pitches) {
          const i=remaining.findIndex(p=>p.pitch===pitch);
          if (i<0) return fail();
          const head=remaining.splice(i,1)[0].head;
          if (head < 0) return fail();
          heads.push({ key:original.key, head, individual:true, voice,labelVoice,
            onset:Math.min(...[original.note.currentTrackWholeNotes].flat() as number[])+(original.grace?.effectiveDuration??0),
            description:(overlay?'overlay, ':'')+visibleNoteDescription(note, written[head], effectivePitch(event.key,head)) });
        }
      }
    }
    if (voices.size !== projected.voices.size || !heads.length) return fail();
    proof = {canonical, source:render.source, heads};
    directModels.set(render.model, proof);
  }
  const elements = render.host.querySelectorAll<SVGUseElement>('use[data-p5-head]');
  const hidden=new Set(render.hiddenHeads);
  if (elements.length + hidden.size !== proof.heads.length) return fail();
  const heads: VisibleHead[] = [];
  for (const element of elements) {
    const id = Number(element.dataset.p5Head);
    const identity = proof.heads[id];
    if (!Number.isInteger(id) || !identity || heads[id] || hidden.has(id)) return fail();
    heads[id] = {...identity, element, copy:render.copy};
  }
  return hidden.size ? heads.filter(Boolean) : heads;
}
