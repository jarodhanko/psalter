import type { Instrument } from './instrumentIds';

export const sustainLevels = ['Off', 'Light', 'Medium', 'Strong'] as const;
export type SustainLevel = 0 | 1 | 2 | 3;
export const isSustainLevel = (value: number): value is SustainLevel => value === 0 || value === 1 || value === 2 || value === 3;
type PianoInstrument = 'piano' | 'concertGrand' | 'warmGrand';
export const isPianoInstrument = (instrument: Instrument): instrument is PianoInstrument =>
  instrument === 'piano' || instrument === 'concertGrand' || instrument === 'warmGrand';
const session: Partial<Record<PianoInstrument, SustainLevel>> = {};
const key = (instrument: PianoInstrument) => 'psalter.pianoSustain.' + instrument;

export function pianoSustain(instrument: PianoInstrument): SustainLevel {
  const selected = session[instrument];
  if (selected !== undefined) return selected;
  try {
    const saved = localStorage.getItem(key(instrument));
    if (saved !== null && /^[0-3]$/.test(saved)) return Number(saved) as SustainLevel;
    // Read through the legacy Warm grand switch without overwriting it.
    // A missing switch never stands for an explicitly selected Off.
    if (instrument === 'warmGrand' && localStorage.getItem('psalter.warmGrandPedal') === 'off') return 0;
  } catch { /* Storage can be unavailable in a private session. */ }
  return 3;
}

export function setPianoSustain(instrument: PianoInstrument, level: SustainLevel) {
  session[instrument] = level;
  try { localStorage.setItem(key(instrument), String(level)); }
  catch { /* Keep the active session's choice. */ }
}
