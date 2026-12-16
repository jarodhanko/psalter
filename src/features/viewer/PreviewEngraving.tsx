import { ScorePending } from './ScorePending';
import { bindDirectHeads } from './previewHeadBinding';
import { clearSungInk, hasSungWordClearance } from './previewLyricClearance';
import { fitOpeningSystems } from './previewOpeningFit';
import { prepareQualifiedProjection } from './previewQualification';
import { hasPreviewProof, readPreviewProof } from './previewProofPack';
import type { DirectScoreModel, RegisterVisibleScore } from './playbackTracking';
import { PrintedHymnalContext } from './PrintedHymnalContext';
import { useContext, useId, useLayoutEffect, useRef, useState } from 'react';

// Reuse at most two fully idle engravers (the two most recent groups).
// Each initialize message verifies the new source and resets the worker's
// model, namespace, glyph cache and layouts. A busy or failed job must not
// be recycled: a late event from it could otherwise reach another score.
const idle = new Map<Worker, number>();
let started = false;
function acquireEngraver(): Worker {
  const worker = idle.keys().next().value;
  started = true;
  if (!worker) return new Worker('/preview-renderer/engrave-v12.js');
  window.clearTimeout(idle.get(worker));
  idle.delete(worker);
  return worker;
}
function parkEngraver(worker: Worker) {
  worker.onmessage = null;
  const discard = () => {
    worker.terminate();
    window.clearTimeout(idle.get(worker));
    idle.delete(worker);
  };
  if (idle.size >= 2) return discard();
  worker.onerror = worker.onmessageerror = discard;
  idle.set(worker, window.setTimeout(discard, 60000));
}

export async function warmPreview(song: string) {
  if (!hasPreviewProof(song)) return;
  // Warm only the engine. No notation is sent until verification succeeds.
  if (!started) parkEngraver(acquireEngraver());
  await readPreviewProof(song);
}

type Size = { width: number; scale: number };
export type PreviewEngravingProps = { canonical: string; sources: readonly string[]; groupSize: number; steps: number; mask: number; learner: boolean; source: string; musicOnly: boolean; copy?: number; songId: string; scale: number; label: string; onFailure: (source: string, layoutOnly?: boolean) => void; registerVisible?: RegisterVisibleScore };

// The last syllable can extend past a system after the browser chooses its
// available serif face. Only the two source editions with this edge case
// request this check. Keep every syllable inside its actual SVG viewport.
function sungWordsFit(host:HTMLElement) {
  for(const svg of host.querySelectorAll('svg')){
    const system=svg.getBoundingClientRect();
    for(const text of svg.querySelectorAll('text.f0')){
      const word=text.getBoundingClientRect();
      if(word.width && (word.left<system.left-2 || word.right>system.right+2))return false;
    }
  }
  return true;
}

export function PreviewEngraving({canonical, sources, groupSize, steps, mask, learner, source, musicOnly, copy = 0, songId, scale, label, onFailure, registerVisible}: PreviewEngravingProps) {
  const namespace = useId().replace(/[^a-z0-9]/gi, '');
  const printed = useContext(PrintedHymnalContext);
  const hostRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef<HTMLStyleElement>(null);
  const latestScale = useRef(scale);
  latestScale.current = scale;
  const scheduleRef = useRef<() => void>(() => {});
  const register = useRef(registerVisible);
  const bind = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    setReady(false);
    // Mask only complete lyric fields and preserve source coordinates. This
    // gives engraving and keyboard descriptions the same music-only view.
    let visualSource = '', courtesyAccidentals = learner, layerSong:string|undefined, hiddenHeads:readonly number[]|undefined;
    let model: DirectScoreModel | undefined, dispose: (() => void) | undefined;
    const rebind = () => {
      dispose?.(); dispose = undefined;
      if (model && host.firstElementChild) dispose = register.current?.({
        host, direct:true, layerSong,hiddenHeads,bindHeads:bindDirectHeads, model, source:visualSource, steps, learner:courtesyAccidentals, copy, supported:true, onUnsupported:fail,
      });
    };
    let worker: Worker | undefined;
    let stopped = false, workerReady = false, inFlight = false, revision = 0;
    let lastPosted = 0, frame = 0;
    let wanted: Size | undefined;
    const send = () => {
      if (!worker || stopped || inFlight || !workerReady || !wanted || lastPosted === revision) return;
      lastPosted = revision;
      inFlight = true;
      worker.postMessage({ ...wanted, id: revision });
    };
    const measure = () => {
      frame = 0;
      const css = getComputedStyle(host);
      const width = host.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
      if (width <= 0 || (wanted?.width === width && wanted.scale === latestScale.current)) return;
      wanted = { width, scale: latestScale.current };
      revision++;
      send();
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    const fail = (layoutOnly?: unknown) => { if (!stopped) { stopped = true; onFailure(source,layoutOnly === true); } };
    bind.current = rebind;
    prepareQualifiedProjection(songId, canonical, sources, copy, groupSize, steps, mask, learner, musicOnly).then(({display, edition, checkOpening}) => {
      if (stopped) return;
      layerSong=edition[3]?.layers?.id;
      courtesyAccidentals = learner || edition[3]?.c === 1;
      visualSource = musicOnly ? display.replace(/^[wW]:[^\r\n]*/gm, line => '%'.padEnd(line.length)) : display;
      worker = acquireEngraver();
      worker.onerror = fail;
      worker.onmessageerror = fail;
      worker.onmessage = ({ data }) => {
        if (stopped) return;
        if (data.failed) {
          if (data.layoutOnly && data.id !== undefined) {
            inFlight = false;
            // A worker message may arrive before ResizeObserver or the pinch
            // animation frame. Re-read the actual geometry before rejecting it.
            cancelAnimationFrame(frame);
            measure();
            if (data.id !== revision) { send(); return; }
            fail(true);
          } else fail();
          return;
        }
        if (data.ready) { workerReady = true; send(); return; }
        inFlight = false;
        if (frame) { cancelAnimationFrame(frame); measure(); }
        // The immutable source model and font belong to the worker session,
        // including when the first geometry is superseded before it arrives.
        model ??= data.model;hiddenHeads??=data.hiddenHeads;
        if (data.fontFace && faceRef.current && faceRef.current.textContent !== data.fontFace) faceRef.current.textContent = data.fontFace;
        if (data.id === revision) {
          const template = document.createElement('template');
          template.innerHTML = data.svg;
          if (!template.content.querySelector('svg')) { fail(); return; }
          const focused = document.activeElement;
          const focusedHead = focused instanceof SVGElement && host.contains(focused) ? focused.dataset.p5Head : undefined;
          host.replaceChildren(template.content);
          if (checkOpening && (!fitOpeningSystems(host) || edition[3]?.guardInk && !clearSungInk(host))) { fail(true); return; }
          if (edition[3]?.lyricEdge && !sungWordsFit(host)) { fail(true); return; }
          if (edition[3]?.minWordGap && !hasSungWordClearance(host, edition[3].minWordGap)) { fail(true); return; }
          if (!model) { fail(); return; }
          rebind();
          if (focusedHead !== undefined) host.querySelector<SVGElement>(`[data-p5-head="${focusedHead}"]`)?.focus({preventScroll:true});
          host.dataset.engravedScale = String(data.scale);
          setReady(true);
        }
        send();
      };
      worker.postMessage({ source:display, edition, printed, musicOnly, namespace });
    }).catch(fail);
    scheduleRef.current = schedule;
    const observer = new ResizeObserver(schedule);
    observer.observe(host);
    measure();
    return () => {
      const reusable = !stopped && workerReady && !inFlight && !!model;
      stopped = true;
      dispose?.();
      bind.current = () => {};
      if (worker && reusable) parkEngraver(worker);
      else worker?.terminate();
      cancelAnimationFrame(frame);
      observer.disconnect();
      scheduleRef.current = () => {};
    };
  }, [canonical, sources, groupSize, source, steps, mask, learner, musicOnly, copy, namespace, songId, onFailure, printed]);
  useLayoutEffect(() => {
    if (register.current !== registerVisible) {
      register.current = registerVisible;
      bind.current();
    }
  }, [registerVisible]);
  useLayoutEffect(() => scheduleRef.current(), [scale]);

  return <><style ref={faceRef}/>
    <div className="preview-score-stage">
      {!ready && <ScorePending quiet overlay />}
      <div ref={hostRef} className="score-canvas" data-pinch-candidate="abc2svg" role="group" aria-label={label} aria-busy={!ready}/>
    </div></>;
}
