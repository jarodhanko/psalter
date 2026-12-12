type MidiProfile = 'generic' | 'px-s3000' | 'yamaha-p70' | 'yamaha-p71' | 'roland-fpx' | 'kawai-es120' | 'korg-b2';
type ToneTuple = readonly [id: string, name: string, bankColumn: number, program: number];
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

// Yamaha P-70/P-70S Owner's Manual, p. 28: LSB, zero-based program.
export const yamahaP70ToneGroups = [
  ['Pianos', true, [
    ['p70-grand-1', 'Grand Piano 1', 122, 0],
    ['p70-grand-2', 'Grand Piano 2', 112, 0],
    ['p70-ep-1', 'E.Piano 1', 122, 5],
    ['p70-ep-2', 'E.Piano 2', 122, 4],
  ]],
  ['Organ, strings and more', false, [
    ['p70-organ-1', 'Church Organ 1', 123, 19],
    ['p70-organ-2', 'Church Organ 2', 122, 19],
    ['p70-strings', 'Strings', 122, 48],
    ['p70-harpsichord-1', 'Harpsichord 1', 122, 6],
    ['p70-harpsichord-2', 'Harpsichord 2', 123, 6],
    ['p70-vibraphone', 'Vibraphone', 122, 11],
  ]],
] as const satisfies readonly ToneGroup[];

// The P-71 manual lists the same ten voices and MIDI CC/PC reception.
// Use the companion-model Yamaha P-45 MIDI Reference p.2 for the bank map;
// the P-71 hardware mapping has not been independently measured.
const yamahaP71ToneGroups = [
  ['Pianos', true, [
    ['p71-grand-1', 'Grand Piano 1', 0, 0],
    ['p71-grand-2', 'Grand Piano 2', 2, 1],
    ['p71-ep-1', 'E. Piano 1', 1, 4],
    ['p71-ep-2', 'E. Piano 2', 0, 5],
  ]],
  ['Organ, strings and more', false, [
    ['p71-organ-1', 'Pipe Organ 1', 1, 19],
    ['p71-organ-2', 'Pipe Organ 2', 0, 19],
    ['p71-strings', 'Strings', 0, 48],
    ['p71-harpsichord-1', 'Harpsichord 1', 0, 6],
    ['p71-harpsichord-2', 'Harpsichord 2', 1, 6],
    ['p71-vibraphone', 'Vibraphone', 0, 11],
  ]],
] as const satisfies readonly ToneGroup[];

// Kawai ES120 MIDI Settings Manual p.4, Multi-timbral OFF. The
// sequential 1-based table is Program Change only (no Bank Select).
const kawaiGroups = [
  ['Pianos', true, [
    ["es120-sk-ex-concert","SK-EX Concert",0,0],
    ["es120-ex-concert","EX Concert",0,1],
    ["es120-upright-classic","Upright Classic",0,2],
    ["es120-sk-ex-jazz","SK-EX Jazz",0,3],
    ["es120-ex-pop","EX Pop",0,4],
    ["es120-sk-ex-mellow","SK-EX Mellow",0,5],
    ["es120-ex-mellow","EX Mellow",0,6],
    ["es120-ex-modern","EX Modern",0,7],
    ["es120-tine-ep","Tine EP",0,8],
    ["es120-reed-ep","Reed EP",0,9],
    ["es120-reed-ep-2","Reed EP 2",0,10],
    ["es120-modern-ep","Modern EP",0,11],
  ]],
  ['Organ, strings and more', false, [
    ["es120-jazz-organ","Jazz Organ",0,12],
    ["es120-blues-organ","Blues Organ",0,13],
    ["es120-ballad-organ","Ballad Organ",0,14],
    ["es120-diapason","Diapason",0,15],
    ["es120-slow-strings","Slow Strings",0,16],
    ["es120-string-ensemble","String Ensemble",0,17],
    ["es120-choir","Choir",0,18],
    ["es120-new-age-pad","New Age Pad",0,19],
    ["es120-wood-bass","Wood Bass",0,20],
    ["es120-electric-bass","Electric Bass",0,21],
    ["es120-wood-bass-ride","Wood Bass & Ride",0,22],
    ["es120-harpsichord","Harpsichord",0,23],
    ["es120-vibraphone","Vibraphone",0,24],
  ]],
] as const satisfies readonly ToneGroup[];

// Korg B2 Owner's Manual p.E-4: MSB 121, table LSB and wire program.
const korgGroups = [
  ['Pianos', true, [
    ["b2-german","German Concert Piano",0,0],
    ["b2-classic","Classic Piano",0,1],
    ["b2-italian","Italian Concert Piano",1,0],
    ["b2-jazz","Jazz Piano",1,1],
    ["b2-ballad","Ballad Piano",2,0],
    ["b2-stage-ep","Stage E.Piano",0,4],
    ["b2-sixties-ep","60’s E.Piano",1,4],
    ["b2-digital-ep","Dig. E.Piano",0,5],
  ]],
  ['Organ, strings and more', false, [
    ["b2-harpsichord","Harpsichord",0,6],
    ["b2-pipe-organ","Pipe Organ",0,19],
    ["b2-electric-organ","Electric Organ",0,16],
    ["b2-strings","Strings",0,48],
  ]],
] as const satisfies readonly ToneGroup[];

export type PanelTone = { msb: number; program: number };
type KeyboardTone = { program: number; piano: boolean; name: string } &
  ({ msb: number; lsb: number } | { msb?: undefined; lsb?: undefined });
const tones = new Map<string, KeyboardTone>();

const captured = new WeakMap<MIDIOutput, PanelTone>();
const sent = new WeakMap<MIDIOutput, PanelTone & { until: number }>();
export const markMidiToneSent = (output: MIDIOutput, tone: PanelTone) => sent.set(output, { ...tone, until: performance.now() + 150 });
export function isMidiToneEcho(output: MIDIOutput, tone: PanelTone, now: number) {
  const last = sent.get(output);
  return last && now <= last.until && tone.msb === last.msb && tone.program === last.program;
}
export const capturedPanelTone = (output: MIDIOutput) => captured.get(output);
export function setCapturedPanelTone(output: MIDIOutput, tone?: PanelTone) {
  if (tone) captured.set(output, tone);
  else captured.delete(output);
}
for (const [, piano, group] of casioToneGroups) {
  for (const [id, name, msb, program] of group) tones.set(id, { msb, lsb: 0, program, piano, name });
}
function nativeMap(groups: readonly ToneGroup[], msb?: number) {
  const result = new Map<string, KeyboardTone>();
  for (const [, piano, group] of groups) for (const [id, name, lsb, program] of group) {
    const tone = { program, piano, name };
    result.set(id, msb === undefined ? tone : { ...tone, msb, lsb });
  }
  return result;
}
const nativeProfiles = {
  'yamaha-p70': { groups: yamahaP70ToneGroups, key: 'p70-tone', tones: nativeMap(yamahaP70ToneGroups, 0) },
  'yamaha-p71': { groups: yamahaP71ToneGroups, key: 'p71-tone', tones: nativeMap(yamahaP71ToneGroups, 108) },
  'kawai-es120': { groups: kawaiGroups, key: 'es120-tone', tones: nativeMap(kawaiGroups) },
  'korg-b2': { groups: korgGroups, key: 'b2-tone', tones: nativeMap(korgGroups, 121) },
} as const;
export function midiToneGroups(model: MidiProfile): readonly ToneGroup[] {
  if (model === 'px-s3000') return casioToneGroups;
  if (model === 'generic' || model === 'roland-fpx') return [];
  return nativeProfiles[model].groups;
}
type ToneKey = typeof nativeProfiles[keyof typeof nativeProfiles]['key'];
type Preference = Partial<Record<'model' | 'tone' | ToneKey, string>>;
const prior = new WeakMap<MIDIOutput, Preference>();
function read(output: MIDIOutput, type: keyof Preference) {
  const chosen = prior.get(output)?.[type];
  if (chosen !== undefined) return chosen;
  try { return localStorage.getItem('psalter.midi.' + type + '.' + output.id) ?? undefined; }
  catch { return undefined; }
}
function write(output: MIDIOutput, type: keyof Preference, value: string) {
  prior.set(output, { ...prior.get(output), [type]: value });
  try { localStorage.setItem('psalter.midi.' + type + '.' + output.id, value); }
  catch { /* The session still retains the explicit choice. */ }
}

export const canUseCasioProfile = (output: MIDIOutput) => !/\b(?:alesis|recital)\b/i.test(output.name + ' ' + output.manufacturer);

export const isPxS3000Name = (name?: string | null) => /(?:^|[^a-z0-9])px[\s-]*s[\s-]*3000(?:bk)?(?:$|[^a-z0-9])/i.test(name ?? '');

export const isCasioPanelPort = (port: MIDIPort) =>
  !/\b(?:alesis|recital)\b/i.test(port.name + ' ' + port.manufacturer) &&
  (isPxS3000Name(port.name) || /\bcasio\s+(?:usb[\s-]*)?midi\b/i.test(port.name ?? ''));

// Generic USB/DIN interfaces do not identify the connected keyboard.
// Named Casio and Alesis ports should not offer another maker's bank or channel.
const hasCasioPortName = (output: MIDIOutput) =>
  isCasioPanelPort(output) || /\bcasio\b/i.test(output.name + ' ' + output.manufacturer);
const modelOptions: readonly (readonly [MidiProfile, string])[] = [
  ['generic', 'Generic MIDI keyboard'],
  ['px-s3000', 'Casio PX-S3000'],
  ['yamaha-p70', 'Yamaha P-70 / P-70S'],
  ['yamaha-p71', 'Yamaha P-71 / P-71B'],
  ['roland-fpx', 'Roland FP-30X / FP-60X / FP-90X'],
  ['kawai-es120', 'Kawai ES120 (Multi-timbral Off)'],
  ['korg-b2', 'Korg B2'],
];
export function midiModels(output: MIDIOutput) {
  return !canUseCasioProfile(output) ? modelOptions.slice(0, 1)
    : hasCasioPortName(output) ? modelOptions.slice(0, 2) : modelOptions;
}

export function midiProfile(output: MIDIOutput): MidiProfile {
  if (!canUseCasioProfile(output)) return 'generic';
  const saved = read(output, 'model');
  const known = midiModels(output).find(([profile]) => profile === saved);
  if (known) return known[0];
  // CASIO USB-MIDI is shared by different models; it is not model evidence.
  return isPxS3000Name(output.name) ? 'px-s3000' : 'generic';
}
export function setMidiProfile(output: MIDIOutput, value: string) {
  if (midiModels(output).some(([profile]) => profile === value)) write(output, 'model', value);
}
export const midiChannelIndex = (model: MidiProfile) => model === 'roland-fpx' ? 3 : 0;

export function midiTone(output: MIDIOutput) {
  const model = midiProfile(output);
  if (model === 'px-s3000') {
    const saved = read(output, 'tone');
    return saved === '' || (saved === 'panel' && isCasioPanelPort(output)) || (saved !== undefined && tones.has(saved)) ? saved : 'mellow';
  }
  if (model === 'generic' || model === 'roland-fpx') return '';
  const native = nativeProfiles[model];
  const saved = read(output, native.key);
  return saved && native.tones.has(saved) ? saved : '';
}
export function setMidiTone(output: MIDIOutput, value: string) {
  const model = midiProfile(output);
  if (model === 'px-s3000' && (value === '' || (value === 'panel' && isCasioPanelPort(output)) || tones.has(value))) write(output, 'tone', value);
  if (model === 'generic' || model === 'px-s3000' || model === 'roland-fpx') return;
  const native = nativeProfiles[model];
  if (value === '' || native.tones.has(value)) write(output, native.key, value);
}
export const casioTone = (id: string) => tones.get(id);

export function resolvedMidiTone(output: MIDIOutput) {
  const model = midiProfile(output), id = midiTone(output);
  if (model === 'generic' || model === 'roland-fpx') return undefined;
  if (model !== 'px-s3000') return nativeProfiles[model].tones.get(id);
  if (id !== 'panel') return tones.get(id);
  const match = captured.get(output);
  if (!match) return tones.get('mellow');
  const known = [...tones.values()].find(tone => tone.msb === match.msb && tone.program === match.program);
  return { ...match, lsb: 0, piano: known?.piano ?? false, name: known?.name };
}
