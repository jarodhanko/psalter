import { useSyncExternalStore } from 'react';

const rendererKey = 'psalter.score-renderer.v1';
const choiceEvent = 'psalter-renderer-choice';
let sessionChoice: boolean | undefined;

export function previewRendererEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  if (sessionChoice !== undefined) return sessionChoice;
  try {
    const stored = localStorage.getItem(rendererKey);
    if (stored === 'abcjs' || stored === 'abc2svg') return stored === 'abc2svg';
  } catch { /* Use this visit's default when browser storage is unavailable. */ }
  return true;
}

function subscribe(notify: () => void) {
  const syncStorage = (event: StorageEvent) => {
    if (event.key === rendererKey || event.key === null) { sessionChoice = undefined; notify(); }
  };
  window.addEventListener(choiceEvent, notify);
  window.addEventListener('storage', syncStorage);
  return () => {
    window.removeEventListener(choiceEvent, notify);
    window.removeEventListener('storage', syncStorage);
  };
}

export function usePreviewRenderer() {
  return useSyncExternalStore(subscribe, previewRendererEnabled);
}

export function selectPreviewRenderer(enable: boolean) {
  sessionChoice = enable;
  try { localStorage.setItem(rendererKey, enable ? 'abc2svg' : 'abcjs'); }
  catch { /* Keep the explicit choice for this visit. */ }
  window.dispatchEvent(new Event(choiceEvent));
}

/** A comparison link or deployment switch can retain Standard printing. */
export function experimentalPrintEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const requested = new URLSearchParams(window.location.search).get('previewPrint');
  return import.meta.env.VITE_EXPERIMENTAL_PRINT !== '0' && requested !== '0';
}

/** Keep Standard visible and place a firm upper bound on print preparation,
 * including a failed or stalled download of the experimental module. */
export function beginExperimentalPrint(host: HTMLElement, settings: Parameters<typeof import('./experimentalPrint').prepareExperimentalPrint>[1], ready: () => void) {
  const abort = new AbortController();
  host.dataset.printPending = 'true';
  const stop = () => {
    window.clearTimeout(timeout);
    abort.abort();
    delete host.dataset.printPending;
  };
  const finish = () => {
    if (abort.signal.aborted) return;
    stop();
    if (host.isConnected) ready();
  };
  const timeout = window.setTimeout(finish, 4500);
  void import('./experimentalPrint')
    .then(({prepareExperimentalPrint}) => prepareExperimentalPrint(host, settings, abort.signal))
    .catch(() => { /* Standard remained available throughout. */ }).finally(finish);
  return stop;
}
