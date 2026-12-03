const cohortKey = 'psalter.reader-defaults.v1';
let sessionDefault: boolean | undefined;

export function usesNewReaderDefaults(): boolean {
  if (typeof window === 'undefined') return true;
  if (sessionDefault !== undefined) return sessionDefault;
  try {
    const recorded = localStorage.getItem(cohortKey);
    if (recorded === 'existing' || recorded === 'new') return sessionDefault = recorded === 'new';
    // Previous versions saved the instrument on the first usable score but
    // erased an explicit Classic choice. Keep ambiguous existing installs as they were.
    const existing = localStorage.getItem('psalter.instrument') !== null
      || localStorage.getItem('psalter.interface-theme.v1') !== null
      || localStorage.getItem('psalter.followPlayingNotes') !== null
      || !!window.history.state?.psalterViewer || !!navigator.serviceWorker?.controller;
    sessionDefault = !existing;
    localStorage.setItem(cohortKey, existing ? 'existing' : 'new');
  } catch {
    sessionDefault ??= true;
  }
  return sessionDefault;
}

