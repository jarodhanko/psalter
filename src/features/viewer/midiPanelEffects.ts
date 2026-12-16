import { midiProfile } from './midiTones';

// MIDI 1.0 sound / effect-depth controls only. A keyboard may send none.
// https://midi.org/midi-1-0-control-change-messages
// Never mirror volume, sustain, channel resets, notes, or arbitrary MIDI.
const controls = new Map([
  [1, 'Modulation'], [71, 'Resonance'], [72, 'Release'], [73, 'Attack'], [74, 'Filter cutoff'],
  [76, 'Vibrato rate'], [77, 'Vibrato depth'], [78, 'Vibrato delay'],
  [91, 'Reverb send'], [93, 'Chorus send'],
]);
function controlLabel(output: MIDIOutput, cc: number) {
  if (cc === 94) {
    const profile = midiProfile(output);
    if (profile === 'px-s3000') return 'Delay send';
    if (profile === 'yamaha-p70') return 'Effect 4 depth';
  }
  return controls.get(cc);
}
const sessions = new WeakMap<MIDIOutput, Map<number, number>>();
const choices = new WeakMap<MIDIOutput, Map<string, boolean>>();
const key = (output: MIDIOutput, profile: string) => 'psalter.midi.copyEffects.' + profile + '.' + output.id;

export function panelEffectCopyEnabled(output: MIDIOutput) {
  const profile = midiProfile(output);
  const choice = choices.get(output)?.get(profile);
  if (choice !== undefined) return choice;
  try {
    const saved = localStorage.getItem(key(output, profile));
    if (saved === 'on' || saved === 'off') return saved === 'on';
  } catch { /* The session can work without storage. */ }
  return profile === 'px-s3000';
}
export function setPanelEffectCopy(output: MIDIOutput, enabled: boolean) {
  const profile = midiProfile(output);
  const saved = choices.get(output) ?? new Map<string, boolean>();
  saved.set(profile, enabled);
  choices.set(output, saved);
  try { localStorage.setItem(key(output, profile), enabled ? 'on' : 'off'); } catch { /* Session only. */ }
  clearPanelEffects(output);
}
export function clearPanelEffects(output: MIDIOutput) { sessions.get(output)?.clear(); }
export function capturePanelEffect(output: MIDIOutput, cc: number, value: number) {
  if (!panelEffectCopyEnabled(output)) return false;
  const effects = sessions.get(output) ?? new Map<number, number>();
  if (!controlLabel(output, cc) ||
    !Number.isInteger(value) || value < 0 || value > 127 || effects.get(cc) === value) return false;
  effects.set(cc, value);
  sessions.set(output, effects);
  return true;
}
export function panelEffectLabels(output: MIDIOutput) {
  return [...(sessions.get(output)?.keys() ?? [])].map(cc => controlLabel(output, cc)!);
}
export function applyPanelEffects(output: MIDIOutput, channel: number) {
  if (!panelEffectCopyEnabled(output)) return;
  for (const [cc, value] of sessions.get(output) ?? []) {
    if (controlLabel(output, cc)) output.send([0xb0 | channel, cc, value]);
  }
}
