import abcjs from 'abcjs';
import { materializeAbcTranspose } from '../export/transposeAbc';

type Key = Pick<abcjs.KeySignature, 'root' | 'acc' | 'mode' | 'accidentals'>;
type Edit = { end: number; text: string };
const fail = (code: string): never => { throw Object.assign(new Error('Unverified transposed engraving.'), {code}); };
const spelling = (key: Key) => JSON.stringify([key.root,key.acc,key.mode,(key.accidentals ?? []).map(a => [a.note,a.acc])]);
const token = /^(?:\^\^|__|\^|_|=)?[A-Ga-g][,']*$/;

function writtenPitch(p: NonNullable<abcjs.VoiceItemNote['pitches']>[number]): string {
  const symbols: Record<string,string> = {natural:'=',flat:'_',sharp:'^',dblflat:'__',dblsharp:'^^'};
  const accidental = p.accidental ? symbols[p.accidental] : '';
  if (accidental === undefined || !Number.isInteger(p.pitch) || Math.abs(p.pitch) > 70) return fail('spelling-unsupported-head');
  const octave = Math.floor(p.pitch / 7), letter = 'CDEFGAB'[((p.pitch % 7) + 7) % 7];
  // The parser's auxiliary name can be stale for a transposed double flat.
  // Its engraved diatonic position and explicit accidental are authoritative.
  return accidental + (octave > 0 ? letter.toLowerCase() + "'".repeat(octave - 1) : letter + ','.repeat(-octave));
}

/** Resolve a head only inside its own parser-bound written event. Quoted
 * annotations and named decorations can contain pitch letters too. */
function headTokens(source: string, note: abcjs.VoiceItemNote) {
  const start = note.startChar, end = note.endChar;
  if (start === undefined || end === undefined || start < 0 || end <= start) return fail('spelling-note-span');
  const literal = source.slice(start, end);
  const tokens: {name: string; at: number}[] = [];
  for (const part of literal.matchAll(/"[^"\r\n]*"|![^!\r\n]*!|\+[^+\r\n]*\+|(?:\^\^|__|\^|_|=)?[A-Ga-g][,']*/g)) {
    if (token.test(part[0])) tokens.push({name:part[0],at:start + part.index});
  }
  if (tokens.length !== note.pitches?.length || tokens.some((p,i) => p.name !== note.pitches![i].name)) return fail('spelling-unowned-head');
  return tokens;
}

/** Preview-only display copy. The exporter's output already preserves the
 * sounding performance. Materialize the Standard viewer's actual written
 * pitches and tonic, including its repeat of (or omission of) each explicit
 * accidental. Every resulting edition is separately re-parsed and compared
 * for sounding pitch, tie segments, written spelling and the real synth. */
export function materializePreviewTranspose(source: string, steps: number): string {
  const printed = materializeAbcTranspose(source, steps);
  if (!steps) return printed;
  const reference = abcjs.parseOnly(source, {visualTranspose:steps})[0];
  const actual = abcjs.parseOnly(printed)[0];
  const edits = new Map<number, Edit>();
  const add = (at: number, end: number, newText: string) => {
    const previous = edits.get(at);
    if (previous && (previous.end !== end || previous.text !== newText)) return fail('spelling-conflicting-source-owners');
    edits.set(at,{end,text:newText});
  };
  const keyAt = (at: number, before: Key, after: Key) => {
    if (spelling(before) === spelling(after)) return;
    const k = /^(?:\[?K:[ \t]*)([A-G][#b]?)/.exec(printed.slice(at));
    if (!k || k[1] !== before.root + before.acc || after.mode !== before.mode || !/^[A-G][#b]?$/.test(after.root + after.acc)) return fail('spelling-key-source');
    const start = at + k[0].length - k[1].length;
    if (printed.slice(start,start+k[1].length) !== after.root+after.acc) add(start,start+k[1].length,after.root+after.acc);
  };
  const originalLines = reference.lines.filter(l => l.staff), visualLines = actual.lines.filter(l => l.staff);
  if (originalLines.length !== visualLines.length || !originalLines.length) return fail('spelling-line-owners');
  const initialExpected = originalLines[0].staff![0].key, initial = visualLines[0].staff![0].key;
  if (!initial || !initialExpected) return fail('spelling-initial-key');
  if (spelling(initial) !== spelling(initialExpected)) {
    const first = /^[ \t]*K:/m.exec(printed);
    if (!first) return fail('spelling-key-source');
    keyAt(first.index + first[0].indexOf('K:'),initial,initialExpected);
  }
  for (const [lineIndex,line] of visualLines.entries()) {
    const ref = originalLines[lineIndex].staff!;
    if (line.staff!.length !== ref.length) return fail('spelling-staff-owners');
    for (const [si,staff] of line.staff!.entries()) {
      const lanes = staff.voices ?? [], referenceLanes = ref[si].voices ?? [];
      if (lanes.length !== referenceLanes.length) return fail('spelling-voice-owners');
      for (const [vi,voice] of lanes.entries()) {
        const expected = referenceLanes[vi];
        if (expected.length !== voice.length) return fail('spelling-event-owners');
        voice.forEach((n,index) => {
          const want = expected[index];
          if (n.el_type !== want.el_type) return fail('spelling-event-owners');
          if (n.el_type === 'key' && want.el_type === 'key') {
            if (n.startChar === undefined) return fail('spelling-key-source');
            keyAt(n.startChar,n as unknown as Key,want as unknown as Key);
          }
          if (n.el_type !== 'note' || want.el_type !== 'note') return;
          if (!!n.rest !== !!want.rest || n.duration !== want.duration || n.pitches?.length !== want.pitches?.length) return fail('spelling-event-owners');
          if (!n.pitches?.some((p,h) => p.pitch !== want.pitches![h].pitch || p.accidental !== want.pitches![h].accidental)) return;
          const tokens = headTokens(printed,n);
          for (const [i,p] of n.pitches.entries()) {
            const target = want.pitches![i];
            if (p.pitch === target.pitch && p.accidental === target.accidental) continue;
            const word = writtenPitch(target);
            if (!word || !token.test(word)) return fail('spelling-unsupported-head');
            add(tokens[i].at,tokens[i].at + tokens[i].name.length, word);
          }
        });
      }
    }
  }
  if (!edits.size) return printed;
  const pieces: string[] = [];
  let from = 0;
  for (const [at,edit] of [...edits].sort(([a],[b]) => a-b)) {
    if (at < from) return fail('spelling-overlapping-source-spans');
    pieces.push(printed.slice(from,at),edit.text);
    from = edit.end;
  }
  pieces.push(printed.slice(from));
  return pieces.join('');
}
