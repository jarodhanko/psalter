import { reviewedTempo } from '../data/songTempo';
import { legacyPsalterById, lyricTranscriptFromAbc } from '../data/legacyPsalterCatalog';
import type { SongbookCatalogSong } from '../domain/songbook';
import { validateSongbookPackage } from '../domain/songbookPackage';
import { revisedPsalterBookId } from '../domain/revisedPsalterIdentity';
import { restrictedRevisedSettings, revisedRightsNotice } from '../data/revisedPsalter/rights';
import predecessors from '../data/revisedPsalter/predecessors.json';
import { reviewedEntries, reviewedManifest } from '../data/revisedPsalter/admission';

const verifiedIds = Object.keys(reviewedEntries);
const voices = [
  { id: 'S', name: 'Soprano', clef: 'treble' }, { id: 'A', name: 'Alto', clef: 'treble' },
  { id: 'T', name: 'Tenor', clef: 'bass' }, { id: 'B', name: 'Bass', clef: 'bass' },
];
const sources = import.meta.glob<string>('../data/revisedPsalter/abc/*.abc', { query:'?raw', import:'default' });
// Slots 1 and 2 are permanent for these two verified scores. Rights rows are
// stable for this edition; if a later review adds a score, preserve its slot.
const ids = [...verifiedIds, ...restrictedRevisedSettings];
const songs: readonly SongbookCatalogSong[] = ids.map((id, index) => {
  const item = reviewedEntries[id];
  const psalm = Number(id.match(/^\d+/)?.[0]);
  const mapped: readonly number[] | undefined = (predecessors as Partial<Record<string, number[]>>)[id];
  const unavailableReason = item ? undefined : revisedRightsNotice(id);
  const olderPsalterNumbers = unavailableReason && mapped?.filter(number => {
    const old = legacyPsalterById['psalter'+number];
    return old?.number === number && old.variant === '' && old.psalmNumber === psalm;
  });
  return { id, number: index + 1, variant: '', catalogId: id, psalmNumber: psalm || undefined,
    title: item?.title ?? 'Rights-restricted setting', tune: item?.tune, composer: item?.composer, meter:item?.meter, note:item?.coverage,
    sourceEditionId: item ? 'revised-2025-' + id : undefined, voices: item ? voices : [],
    ...(item ? { voiceStructure: 'independent-parts' } : { unavailableReason, olderPsalterNumbers: olderPsalterNumbers || undefined }) };
});
const catalog = songs.map(song => ({ number:song.number, songs:[song] }));
if (sources && Object.keys(sources).sort().join() !== verifiedIds.map(id=>'../data/revisedPsalter/abc/'+id+'.abc').sort().join()) {
  throw new Error('Revised Psalter score inventory does not match the reviewed allowlist.');
}

export const revisedPsalter = validateSongbookPackage({
  id: revisedPsalterBookId,
  displayName: 'Psalter 2025 (partial)',
  shortName: 'Psalter 2025',
  manifest: { packageId: revisedPsalterBookId, schemaVersion: 1, corpusVersion: 'revised-2025-reviewed-10',
    releaseVersion: __APP_VERSION__, canonicalCount: ids.length, arrangementCount: ids.length, ...reviewedManifest },
  catalog, songs, range: { first:1, last:ids.length },
  getEntry: number => catalog[number-1],
  clampNumber: number => Math.min(ids.length, Math.max(1, number)),
  select: (number, requestedId) => songs[number-1]?.id === (requestedId ?? songs[number-1]?.id) ? songs[number-1] : undefined,
  async loadSong(id) {
    const item = reviewedEntries[id];
    const song = songs.find(entry => entry.id === id);
    if (!item || !song || revisedRightsNotice(id)) return undefined;
    const notation = await sources['../data/revisedPsalter/abc/'+id+'.abc']?.();
    if (!notation) return undefined;
    if (id === '94A') {
      const { isReviewed94ACue } = await import('../domain/revised94ACue');
      if (!isReviewed94ACue(id, notation)) return undefined;
    }
    const originalTranscript = lyricTranscriptFromAbc(notation);
    // Strip these exact printed verse/footnote anchors from plain reading only.
    // Notation and portable ABC retain each marker as printed.
    const lyricTranscript = (id === '94A' || id === '102A' || id === '102B') ? originalTranscript.map(line => line.kind === 'underlay'
      ? { ...line, text: line.text.replace(/(^|[\s~])(?:₃ᶠ(?=How\b)|₁₅ᶠ(?=Thy\b)|₁₄ff(?=If\b))/g, '$1') } : line) : originalTranscript;
    return { ...song, abc: notation, lyrics: lyricTranscript.map(l=>l.text), lyricTranscript, sourceSha256: item.abcSha256, sourceTimingContext:null,
      defaultTempo: reviewedTempo(song.id, item.abcSha256),
      provenance: { sourceId: id, collection:'Psalter 2025 (verified digital setting)', sourceUrls: item.witnesses,
        credits:[item.composer,item.tune], licenseUrls:[], rights:[
          'The revised edition’s Table of Copyright Permissions (printed edition, p. 688) does not list this setting.',
          'Historical music and lyric text independently checked; no scans, engravings, or recordings from the source edition are included.',
        ], territory:'United States public-domain basis; no worldwide claim',
        editionNotes:[ 'Verified against the revised digital score, not certified as a facsimile of the bound edition.',
          'Stanza numbers and Scripture verse subscripts are distinct. The triangle marks a continuation.' ],
        changes:[ 'Own ABC engraving; line wrapping may differ from the source.' ],
        record:{ review:item.abcSha256, independentTimedWitness:item.timedSha256 },
        catalogRecord:{ id, sourceEditionId:song.sourceEditionId } },
    };
  },
  async loadSearchIndex() {
    return Object.fromEntries(await Promise.all(songs.map(async (song) => {
      const loaded = await this.loadSong(song.id);
      return [song.id, [song.id, song.title, song.tune, song.composer, song.psalmNumber ? 'Psalm '+song.psalmNumber : '',
        ...(loaded?.lyrics ?? [])].filter(Boolean).join(' ').toLowerCase().replace(/[^a-z0-9]+/g,' ')];
    })));
  },
});
