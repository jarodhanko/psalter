import { usePreviewRenderer } from './previewRenderer';
import { getReviewedFermataSource } from './reviewedFermatas';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type abcjs from 'abcjs';
import { bindVisibleHeads, readWrittenScore, TRACKING_UNSUPPORTED } from './playbackTracking';
import type { RegisterVisibleScore, TrackingSchedule, TrackingSelection, VisibleHead } from './playbackTracking';
import {sourceLayerWitness,performedSourceLayers} from './sourceTimedLayers';
import { sourceHeadWitness, withSourceHeads } from './sourceHeadPresentation';
import { bindNotationKeyboard, refreshNotationTabStop } from './playbackNotationControls';
import { readFollowPreference, saveFollowPreference } from './playbackFollowPreference';
import './playbackTracking.css';

const EMPTY_VOICES: readonly { id: string; name?: string }[] = [];

const defaultVoiceNames: Record<string, string> = { s: 'Soprano', t1: 'Soprano', a: 'Alto', t2: 'Alto', t: 'Tenor', b1: 'Tenor', b: 'Bass', b2: 'Bass', default: 'Melody' };

type Run = { schedule: TrackingSchedule; context: Pick<AudioContext, 'currentTime'>; origin: number; copy: number };
type Binding = { heads: VisibleHead[]; unsupported: boolean; dispose: () => void };

/** Selection and display-only state never receive a synth capable of seeking.
 * The only synth read is the validated audio-clock origin after Play starts. */
export function usePlaybackTracking(song: string, abc: string, enabled: boolean, busy?: boolean, voices: readonly { id: string; name?: string }[] = EMPTY_VOICES, allParts = false) {
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  // This reviewed edition has triplets and a fermata across a tie. The same
  // verified written-to-audio clock serves both visible engravers.
  const previewTuplets = usePreviewRenderer();
  const written = useMemo(() => {
    if (!enabled) return undefined;
    try {
      if (!previewTuplets || !allParts) return readWrittenScore(abc,previewTuplets || (song === 'psalter433' && !!getReviewedFermataSource(song, abc)));
      const cue = sourceHeadWitness(song, abc);
      // The exact full-ensemble practice edition includes these printed cues in
      // its piano accompaniment. A partial ensemble keeps its original source.
      const performed = cue?.performance === 'display-only' ? withSourceHeads(cue.source, cue) : performedSourceLayers(abc,sourceLayerWitness(song,abc));
      return readWrittenScore(performed, previewTuplets);
    } catch { return undefined; }
  }, [abc, song, enabled, previewTuplets, allParts]);
  const [pending, setPending] = useState<TrackingSelection>();
  const pendingRef = useRef<TrackingSelection | undefined>(undefined);
  const [notice, setNotice] = useState('');
  const [layoutUnsupported, setLayoutUnsupported] = useState(false);
  const [available, setAvailable] = useState(false);
  const [overlapping, setOverlapping] = useState<readonly VisibleHead[]>([]);
  const focusMemory = useRef<VisibleHead | undefined>(undefined);
  const voiceNames = useMemo(() => new Map(voices.map(voice => [voice.id, voice.name])), [voices]);
  const label = useCallback((head: VisibleHead) => {
    const voice=head.labelVoice??head.voice;
    return (voiceNames.get(voice) ?? defaultVoiceNames[voice.toLowerCase()] ?? voice)+', '+head.description;
  }, [voiceNames]);
  const pointerCancelled = useRef(false);
  const [follow, setFollow] = useState(readFollowPreference);
  const [suspended, setSuspended] = useState(false);
  const followRef = useRef(follow), suspendedRef = useRef(false), busyRef = useRef(busy ?? false);
  const mounted = useRef(enabled);
  const identity = useRef({ song, abc });
  const registry = useRef(new Map<HTMLElement, Binding>());
  const run = useRef<Run | undefined>(undefined);
  const frame = useRef<number | undefined>(undefined);
  const validationFrame = useRef<number | undefined>(undefined);
  const scrollTarget = useRef<SVGElement | undefined>(undefined);
  const markerAnchor = useRef<SVGElement | undefined>(undefined);
  const markerBusy = useRef(false);
  const marker = useRef<SVGTextElement | undefined>(undefined);
  const allHeads = useCallback(() => [...registry.current.values()].flatMap(binding => binding.heads).filter(head => head.element.isConnected), []);
  const paintMasks = useRef(new WeakMap<SVGElement, number>());
  const paint = useCallback(() => {
    const current = run.current;
    const position = current ? current.context.currentTime - current.origin : -1;
    const active = new Set(current?.schedule.intervals.filter(event => event.start <= position && position < event.end).map(event => `${event.key}/${event.head}`));
    const heads = allHeads();
    const requested = pendingRef.current;
    let selected: VisibleHead | undefined;
    for (const head of heads) {
      const picked = requested?.key === head.key && requested.copy === head.copy && (requested.head === undefined || requested.head === head.head);
      if (picked) selected ??= head;
      const sounding = active.has(`${head.key}/${head.head}`) && head.copy === current?.copy;
      const mask = Number(sounding) | (picked ? busyRef.current ? 4 : 2 : 0);
      if (mask === (paintMasks.current.get(head.element) ?? 0)) continue;
      paintMasks.current.set(head.element, mask);
      head.element.setAttribute('aria-pressed', String(!!picked));
      head.element.classList.toggle('playback-sounding-head', sounding);
      head.element.classList.toggle('playback-start-head', !!(mask & 2));
      head.element.classList.toggle('playback-next-head', !!(mask & 4));
    }
    const markerChanged = markerAnchor.current !== selected?.element || markerBusy.current !== busyRef.current || (marker.current && !marker.current.isConnected);
    if (markerChanged) { marker.current?.remove(); marker.current = undefined; markerAnchor.current = selected?.element; markerBusy.current = busyRef.current; }
    if (selected && markerChanged) {
      const svg = selected.element.ownerSVGElement;
      try {
        const box = (selected.element as SVGGraphicsElement).getBBox();
        // Put the label in the same coordinate system as the head, including staff transforms.
        const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        label.textContent = busyRef.current ? 'Next Play' : 'Start';
        label.setAttribute('x', String(box.x)); label.setAttribute('y', String(box.y - 10));
        label.setAttribute('class', 'playback-start-marker');
        if (svg && selected.element.parentNode) { selected.element.parentNode.appendChild(label); marker.current = label; }
      } catch { /* The accessible status still names the pending start. */ }
    }
    if (current && followRef.current && !suspendedRef.current) {
      // Follow the latest reached onset, not the earliest still-sounding head.
      // A held bass on the old system stays red without pulling the viewport back.
      // Keep that frontier through articulation gaps and rests in the other parts.
      const latest = current.schedule.intervals.reduce((time, event) => event.start <= position ? Math.max(time, event.start) : time, -1);
      const frontier = new Set(current.schedule.intervals.filter(event => event.start === latest).map(event => `${event.key}/${event.head}`));
      const target = heads.find(head => head.copy === current.copy && frontier.has(`${head.key}/${head.head}`))?.element;
      if (target && target !== scrollTarget.current && !target.closest('[inert]')) {
        scrollTarget.current = target;
        const rect = target.getBoundingClientRect();
        const toolbar = document.querySelector('.viewer-controls--active');
        const bar = toolbar?.getBoundingClientRect();
        const dockedBelow = toolbar && getComputedStyle(toolbar).bottom !== 'auto';
        const top = dockedBelow ? 24 : Math.max(16, (bar?.bottom ?? 0) + 24);
        const bottom = Math.min(window.innerHeight - 64, dockedBelow && bar ? bar.top - 16 : Infinity);
        if (rect.top < top || rect.bottom > bottom) {
          // Instant scrolling avoids drift and respects reduced motion. Manual input suspends it.
          window.scrollBy({ top: rect.top - top - Math.max(0, (bottom - top) * 0.25), behavior: 'instant' });
        }
      }
    }
  }, [allHeads]);
  // loading() can run before the optional controller has mounted. The parent
  // remains the authority for current loading/playing presentation, including
  // late mount; synchronizing it never changes the captured Play request/audio.
  useLayoutEffect(() => {
    if (!enabled || busy === undefined) return;
    busyRef.current = busy;
    paint();
  }, [busy, enabled, paint]);
  const clearActive = useCallback(() => {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined; run.current = undefined; busyRef.current = false; scrollTarget.current = undefined;
    paint();
  }, [paint]);
  const clearSelection = useCallback((message = '') => {
    pendingRef.current = undefined; setPending(undefined); setOverlapping([]); setNotice(message); paint();
  }, [paint]);
  const interruptFollowing = useCallback(() => {
    if (busyRef.current && followRef.current) { suspendedRef.current = true; setSuspended(true); }
  }, []);
  const chooseHead = useCallback((head: VisibleHead) => {
    if (!allHeads().some(candidate => candidate.element === head.element)) {
      setOverlapping([]); setNotice('That note is no longer visible. Choose a note in the current score.'); return;
    }
    const selection = Object.freeze({ song, key: head.key, copy: head.copy, ...(head.individual ? { head: head.head } : {}) });
    pendingRef.current = selection; setPending(selection); setOverlapping([]); setNotice('');
    focusMemory.current = head; refreshNotationTabStop(allHeads(), focusMemory); paint();
  }, [song, allHeads, paint]);
  const registerVisible = useCallback<RegisterVisibleScore>(registration => {
    if (!enabled) return () => {};
    const previous = registry.current.get(registration.host); previous?.dispose();
    const validateVisibility = () => {
      if (!enabledRef.current) return;
      if (validationFrame.current !== undefined) cancelAnimationFrame(validationFrame.current);
      validationFrame.current = requestAnimationFrame(() => {
        if (!mounted.current) return;
        const selection = pendingRef.current, visible = allHeads();
        setAvailable(visible.length > 0);
        // Layout failures belong to current connected copies, not to the last
        // registration attempt. Keep action/audio notices independent: the same
        // unsupported text can also describe a genuine timing or clock failure.
        setLayoutUnsupported([...registry.current].some(([host, binding]) => host.isConnected && binding.unsupported));
        setOverlapping(previous => previous.length && previous.some(head => !visible.includes(head)) ? [] : previous);
        refreshNotationTabStop(visible, focusMemory);
        // A renderer handoff can briefly unregister the old SVG before the new
        // one binds. A rejected, connected replacement still clears its selection.
        const replacing = written?.previewTuplets && !visible.length && registry.current.size === 0 &&
          !!document.querySelector('[data-preview-score] .score-canvas');
        if (selection && !replacing && !visible.some(head => head.key === selection.key)) clearSelection('The selected start is no longer visible. Play will start at the beginning.');
        else if (selection && visible.length && !visible.some(head => head.key === selection.key && head.copy === selection.copy)) {
          pendingRef.current = Object.freeze({ ...selection, copy: visible.find(head => head.key === selection.key)!.copy }); setPending(pendingRef.current);
        }
        if (run.current && !visible.some(head => head.copy === run.current!.copy)) run.current.copy = visible[0]?.copy ?? 0;
        paint();
      });
    };
    let disposed = false;
    let unsupported = false;
    const removers: (() => void)[] = [];
    let heads: VisibleHead[] = [];
    try {
      if (!written || !enabled) throw new Error(TRACKING_UNSUPPORTED);
      const ties = !registration.direct && registration.tiedParts?.(written, registration);
      heads = ties ? ties.heads : bindVisibleHeads(written, registration, song === '94A');
      if (ties) {
        written.visibleTies = ties.schedule;
        removers.push(() => { if (written.visibleTies === ties.schedule) delete written.visibleTies; });
      }
      // Native click, not ABCJS touchend, owns taps. The browser already
      // cancels pointers for scrolling/pinching; do not invent gesture thresholds.
      const pointerDown = (event: PointerEvent) => { pointerCancelled.current = !event.isPrimary; };
      const pointerCancel = () => { pointerCancelled.current = true; };
      const multiTouch = (event: TouchEvent) => { if (event.touches.length > 1) pointerCancelled.current = true; };
      registration.host.addEventListener('pointerdown', pointerDown, true);
      registration.host.addEventListener('pointercancel', pointerCancel, true);
      registration.host.addEventListener('touchstart', multiTouch, {capture:true, passive:true});
      removers.push(() => {
        registration.host.removeEventListener('pointerdown', pointerDown, true);
        registration.host.removeEventListener('pointercancel', pointerCancel, true);
        registration.host.removeEventListener('touchstart', multiTouch, true);
      });
      const select = (event: MouseEvent) => {
        if (event.defaultPrevented || pointerCancelled.current || disposed || !registration.host.isConnected || registry.current.get(registration.host) !== binding) return;
        // A hollow head's unpainted center targets the surrounding SVG instead
        // of its path. Use only validated, current glyph bounds as a fallback;
        // never choose the nearest note or enlarge targets into adjacent voices.
        const target = event.target;
        const exact = heads.find(head => head.element.isConnected && target instanceof Node && head.element.contains(target));
        // Keyboard/assistive activation identifies one real glyph, even in a unison.
        if (event.detail === 0 && exact) { chooseHead(exact); return; }
        const clickedSystem = registration.direct && target instanceof Element ? target.closest('svg') : undefined;
        const candidates = heads.filter(head => {
          if (clickedSystem && head.element.ownerSVGElement !== clickedSystem) return false;
          if (head === exact) return true;
          if (!head.element.isConnected) return false;
          const box = head.element.getBoundingClientRect();
          return box.width > 0 && box.height > 0 && event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
        });
        if (new Set(candidates.map(head => head.key)).size > 1) {
          const ordered = exact ? [exact, ...candidates.filter(head => head !== exact)] : candidates;
          setOverlapping(ordered.filter((head, index) => ordered.findIndex(candidate => candidate.key === head.key) === index));
          setNotice('These notes overlap. Choose the part below, or use the arrow keys on the music and press Enter.');
          return;
        }
        const head = candidates[0];
        if (!head) return;
        chooseHead(head);
      };
      registration.host.addEventListener('click', select);
      removers.push(() => registration.host.removeEventListener('click', select));
      removers.push(bindNotationKeyboard({ host: registration.host, heads, allHeads, memory: focusMemory, label, select: chooseHead, interrupt: interruptFollowing }));
      if (!registration.direct) for (const head of heads) {
        head.element.classList.add('playback-selectable-head');
        removers.push(() => {
          paintMasks.current.delete(head.element);
          head.element.classList.remove('playback-selectable-head', 'playback-sounding-head', 'playback-start-head', 'playback-next-head');
        });
      }
    } catch {
      unsupported = true;
      if (registration.direct) queueMicrotask(() => { if (!disposed) registration.onUnsupported(); });
    }
    const binding: Binding = { heads, unsupported, dispose: () => {
      if (disposed) return; disposed = true; removers.forEach(remove => remove());
      if (registry.current.get(registration.host) === binding) registry.current.delete(registration.host);
      validateVisibility();
    } };
    registry.current.set(registration.host, binding);
    validateVisibility();
    paint();
    return binding.dispose;
  }, [written, enabled, allHeads, clearSelection, paint, chooseHead, interruptFollowing, label]);
  useEffect(() => {
    if (!enabled) return;
    mounted.current = true;
    if (identity.current.song !== song || identity.current.abc !== abc) {
      pendingRef.current = undefined; setPending(undefined); setOverlapping([]);
      suspendedRef.current = false; setSuspended(false); focusMemory.current = undefined;
      paint(); identity.current = { song, abc };
    }
    return () => { mounted.current = false; clearActive(); marker.current?.remove(); if (validationFrame.current !== undefined) cancelAnimationFrame(validationFrame.current); };
  }, [song, abc, enabled, clearActive, paint]);
  useEffect(() => {
    if (!enabled) return;
    const inReader = (event: Event) => event.target instanceof Element && (() => { const pane = event.target.closest(".desktop-reading-scroll"); return !!pane && pane.scrollHeight > pane.clientHeight; })();
    const suspend = (event: Event) => { if (!inReader(event)) interruptFollowing(); };
    const key = (event: KeyboardEvent) => {
      if (inReader(event) || event.defaultPrevented || (event.target instanceof Element && event.target.closest('input,select,textarea,[contenteditable]'))) return;
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) suspend(event);
    };
    const focus = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.closest('.compact-header, .viewer-drawer, .viewer-controls, .score-settings, .playback-tracking-status, .song-actions, .song-action-panel, .add-to-list-panel')) suspend(event);
    };
    const touch = (event: TouchEvent) => {
      // A two-finger gesture consumed by the score is an engraving resize.
      if (event.touches.length === 1 || !event.defaultPrevented) suspend(event);
    };
    const listeners: Record<string, EventListener> = { focusin: focus as EventListener, wheel: suspend, touchmove: touch as EventListener, keydown: key as EventListener };
    for (const [event, listener] of Object.entries(listeners)) window.addEventListener(event, listener, {passive:true});
    return () => { for (const [event, listener] of Object.entries(listeners)) window.removeEventListener(event, listener); };
  }, [enabled,interruptFollowing]);
  const snapshot = () => pendingRef.current ? Object.freeze({ ...pendingRef.current }) : undefined;
  const loading = () => {
    if (!enabled) return;
    // Only a new explicit Play (or Resume following) begins a fresh follow session.
    busyRef.current = true; suspendedRef.current = false; setSuspended(false); scrollTarget.current = undefined; paint();
  };
  const start = (schedule: TrackingSchedule, context: Pick<AudioContext, 'currentTime'>, synth: abcjs.MidiBuffer | { startTimeSec: number }, selection?: TrackingSelection) => {
    if (!enabled) return;
    const origin = (synth as { startTimeSec?: number }).startTimeSec;
    if (!Number.isFinite(origin)) { setNotice(TRACKING_UNSUPPORTED); return; }
    run.current = { schedule, context, origin: origin!, copy: selection?.copy ?? allHeads()[0]?.copy ?? 0 };
    // Preserve manual movement/focus interruptions made while samples were loading.
    busyRef.current = true;
    const tick = () => { if (!run.current) return; paint(); frame.current = requestAnimationFrame(tick); };
    tick();
  };
  const setAutoScroll = (value: boolean) => { saveFollowPreference(value); followRef.current = value; setFollow(value); suspendedRef.current = false; setSuspended(false); scrollTarget.current = undefined; };
  return { written, pending, notice: notice || (layoutUnsupported ? TRACKING_UNSUPPORTED : ''), available, overlapping, dismissOverlapping: () => { setOverlapping([]); setNotice(''); }, chooseHead, label, registerVisible, snapshot, visibleHeads: allHeads, loading, start, clearActive, clearSelection, setNotice, follow, suspended, setAutoScroll };
}
