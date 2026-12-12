type MidiProfile = 'generic' | 'px-s3000';
type ToneTuple = readonly [id: string, name: string, msb: number, program: number];
type ToneGroup = readonly [name: string, piano: boolean, options: readonly ToneTuple[]];

// PX-S3000 Built-in Music Data Lists, Tone List entries (MSB, program).
export const casioToneGroups = [
  ['Grand pianos', true, [
    ['mellow', 'Grand Piano Mellow', 2, 0],
    ['concert', 'Grand Piano Concert', 3, 0],
    ['bright', 'Grand Piano Bright', 1, 1],
    ['stage', 'Stage Piano', 1, 0],
    ['jazz', 'Jazz Piano', 5, 1],
    ['ambient', 'Ambient Piano', 39, 0],
  ]],
  ['Electric pianos', true, [
    ['dynamic-ep', 'Dynamic EP', 32, 4],
    ['mellow-ep', 'Mellow Electric Piano', 9, 4],
    ['galaxia-ep', 'Galaxia EP', 32, 5],
  ]],
  ['Organs', false, [
    ['pipe-organ', 'Pipe Organ 1', 32, 19],
    ['chapel-organ', 'Chapel Organ', 34, 19],
    ['gospel-organ', 'Gospel Organ', 38, 17],
  ]],
  ['Strings, choir and more', false, [
    ['warm-strings', 'Warm Strings', 5, 48],
    ['slow-choir', 'Slow Choir', 32, 52],
    ['harpsichord', 'Harpsichord 1', 1, 6],
    ['vibraphone', 'Vibraphone 1', 1, 11],
    ['nylon-guitar', 'Nylon String Guitar 1', 1, 24],
    ['flute', 'Solo Flute 1', 32, 73],
    ['oboe', 'Oboe', 1, 68],
  ]],
] as const satisfies readonly ToneGroup[];

const tones = new Map<string, { msb: number; program: number; piano: boolean }>();
for (const [, piano, group] of casioToneGroups) {
  for (const [id, , msb, program] of group) tones.set(id, { msb, program, piano });
}
type Preference = { model?: MidiProfile; tone?: string };
const prior = new WeakMap<MIDIOutput, Preference>();
function read(output: MIDIOutput, type: 'model' | 'tone') {
  const chosen = prior.get(output)?.[type];
  if (chosen !== undefined) return chosen;
  try { return localStorage.getItem('psalter.midi.' + type + '.' + output.id) ?? undefined; }
  catch { return undefined; }
}
function write(output: MIDIOutput, type: 'model' | 'tone', value: string) {
  prior.set(output, { ...prior.get(output), [type]: value });
  try { localStorage.setItem('psalter.midi.' + type + '.' + output.id, value); }
  catch { /* The session still retains the explicit choice. */ }
}

export const canUseCasioProfile = (output: MIDIOutput) => !/\b(?:alesis|recital)\b/i.test(output.name + ' ' + output.manufacturer);

export function midiProfile(output: MIDIOutput): MidiProfile {
  if (!canUseCasioProfile(output)) return 'generic';
  const saved = read(output, 'model');
  if (saved === 'generic' || saved === 'px-s3000') return saved;
  const name = output.name ?? '';
  // CASIO USB-MIDI is shared by different models; it is not model evidence.
  return /(?:^|[^a-z0-9])px[\s-]*s[\s-]*3000(?:bk)?(?:$|[^a-z0-9])/i.test(name) ? 'px-s3000' : 'generic';
}
export function setMidiProfile(output: MIDIOutput, value: string) {
  if (value === 'generic' || (value === 'px-s3000' && canUseCasioProfile(output))) write(output, 'model', value);
}

export function midiTone(output: MIDIOutput) {
  if (midiProfile(output) !== 'px-s3000') return '';
  const saved = read(output, 'tone');
  return saved === '' || (saved !== undefined && tones.has(saved)) ? saved : 'mellow';
}
export function setMidiTone(output: MIDIOutput, value: string) {
  if (midiProfile(output) === 'px-s3000' && (value === '' || tones.has(value))) write(output, 'tone', value);
}
export const casioTone = (id: string) => tones.get(id);
