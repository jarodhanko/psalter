import { formatLyricTranscriptLine, lyricTranscriptStanzaNumber } from '../../domain/lyricTranscript';
import type { SongbookSong } from '../../domain/songbook';
import { reconstructReviewedUnderlayTranscript } from '../../domain/reviewedUnderlay';
import { lyricTranscriptFromAbc } from '../../data/legacyPsalterCatalog';

/** Use line breaks only when the existing syllabified text fits the printed meter
 * exactly, without splitting a word. Irregular meter retains natural wrapping. */
function metricalLines(raw: string, meter: string | undefined): string[] | undefined {
  const label = (meter ?? '').toUpperCase().replace(/[.\s]/g, '');
  const explicit = /^(\d{1,2})\s*s?\s+and\s+(\d{1,2})\s*s?\b/i.exec(meter ?? '');
  const numeric = /^\d{1,2}(?:[.\s]+\d{1,2})+[.]?$/.test(meter?.trim() ?? '')
    ? meter!.match(/\d+/g)?.map(Number) : undefined;
  const units = explicit ? [Number(explicit[1]), Number(explicit[2])] : numeric ?? (label === 'CM' || label === 'CMD' ? [8, 6]
    : label === 'LM' || label === 'LMD' ? [8]
    : label === 'SM' || label === 'SMD' ? [6, 6, 8, 6] : undefined);
  if (!units) return;
  const tokens = raw.replace(/^\s*\d+\.\s*~?\s*/, '').split(/\s+/);
  const lines: string[] = [];
  let syllables = 0, start = 0;
  for (let i = 0; i < tokens.length; i++) {
    syllables += tokens[i].replace(/\\-/g, '').split(/[-~]/).filter(chunk => /\p{L}/u.test(chunk)).length;
    const goal = units[lines.length % units.length];
    if (syllables > goal) return;
    if (syllables === goal && !tokens[i].endsWith('-')) {
      lines.push(formatLyricTranscriptLine({ kind: 'underlay', text: tokens.slice(start, i + 1).join(' ') }));
      syllables = 0;
      start = i + 1;
    }
  }
  return start === tokens.length && lines.length >= 4 && lines.length % units.length === 0 ? lines : undefined;
}

export function getStanzas(song: SongbookSong) {
  const reviewed = reconstructReviewedUnderlayTranscript(song.id, song.abc);
  const rows = reviewed ? lyricTranscriptFromAbc(song.abc, song.id, reviewed)
    : song.lyricTranscript ?? song.lyrics.map(text => ({ kind: 'underlay' as const, text }));
  const stanzas: { number: number; text: string; lines?: string[] }[] = [];
  const loose: string[] = [];
  for (const row of rows) {
    const number = lyricTranscriptStanzaNumber(row);
    const text = formatLyricTranscriptLine(row).replace(/^\s*\d+\.\s*/, '').trim();
    if (!text || !/[\p{L}]/u.test(text) || /^(?:\[.*\]|chorus:?)$/i.test(text)) continue;
    if (number === undefined) {
      if (!stanzas.length && row.kind === 'underlay') loose.push(text);
      continue; // Unnumbered prose includes editorial notes, not extra verses.
    }
    const previous = stanzas.find(stanza => stanza.number === number);
    if (previous) {
      if (previous.text !== text && !previous.text.endsWith(' ' + text)) {
        previous.text += ' ' + text;
        previous.lines = undefined;
      }
    } else {
      const lines = row.kind === 'underlay' ? metricalLines(row.text, song.meter) : undefined;
      stanzas.push({ number, text, lines: lines?.join(' ') === text ? lines : undefined });
    }
  }
  if (loose.length && (!stanzas.length || stanzas[0].number > 1)) {
    stanzas.unshift({ number: 1, text: loose.join(' ') });
  }
  return stanzas;
}


// Non-legacy scores can have unnumbered prose, refrains, and mixed-carrier
// readings. Preserve the exact admitted reader rows; do not infer musical
// repetitions or verse timing from those rows.
export function getPublishedReading(song: SongbookSong) {
  const rows = song.lyricTranscript ?? song.lyrics.map(text => ({ kind: 'underlay' as const, text }));
  return rows.flatMap(row => {
    const text = formatLyricTranscriptLine(row).trim();
    if (!text) return [];
    const number = lyricTranscriptStanzaNumber(row);
    return [{ number: number ?? 0, text, label: number ? 'Verse ' + number : 'Reading' }];
  });
}
