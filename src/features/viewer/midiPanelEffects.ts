import { capturedPanelTone, midiTone } from './midiTones';

// PX-S3000 documented, bidirectional, single-message tone controls.
// Never mirror volume, sustain, channel resets, notes, or arbitrary MIDI.
const controls = new Map([
  [1, 'Modulation'], [71, 'Resonance'], [72, 'Release'], [73, 'Attack'], [74, 'Filter cutoff'],
  [76, 'Vibrato rate'], [77, 'Vibrato depth'], [78, 'Vibrato delay'],
  [91, 'Reverb send'], [93, 'Chorus send'], [94, 'Delay send'],
]);
const sessions = new WeakMap<MIDIOutput, Map<number, number>>();

export function setPanelEffectCopy(output: MIDIOutput, enabled: boolean) {
  if (enabled) sessions.set(output, new Map());
  else sessions.delete(output);
}
export const panelEffectCopyEnabled = (output: MIDIOutput) => sessions.has(output);
export function clearPanelEffects(output: MIDIOutput) { sessions.get(output)?.clear(); }
export function capturePanelEffect(output: MIDIOutput, cc: number, value: number) {
  const effects = sessions.get(output);
  if (!effects || !capturedPanelTone(output) || !controls.has(cc) ||
    !Number.isInteger(value) || value < 0 || value > 127 || effects.get(cc) === value) return false;
  effects.set(cc, value);
  return true;
}
export function panelEffectLabels(output: MIDIOutput) {
  return [...(sessions.get(output)?.keys() ?? [])].map(cc => controls.get(cc)!);
}
export function applyPanelEffects(output: MIDIOutput, channel: number) {
  if (midiTone(output) !== 'panel' || !capturedPanelTone(output)) return;
  for (const [cc, value] of sessions.get(output) ?? []) output.send([0xb0 | channel, cc, value]);
}
