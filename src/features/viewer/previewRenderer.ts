import { useSyncExternalStore } from 'react';
import { usesNewReaderDefaults } from './readerDefaults';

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
  return usesNewReaderDefaults();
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
