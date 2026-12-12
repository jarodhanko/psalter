const key = 'psalter.warmGrandPedal';
let sessionChoice: boolean | undefined;

export function warmGrandPedalEnabled() {
  if (sessionChoice !== undefined) return sessionChoice;
  try { return localStorage.getItem(key) !== 'off'; }
  catch { return true; }
}

export function setWarmGrandPedal(value: boolean) {
  sessionChoice = value;
  try { localStorage.setItem(key, value ? 'on' : 'off'); }
  catch { /* Stay usable without storage. */ }
}
