import { reviewedTempo } from './songTempo';
import type { SongbookCatalogSong, SongbookSong } from '../domain/songbook';
import { lyricTranscriptFromAbc, rightsNoticesFromAbc } from './legacyPsalterCatalog';
import { loadSourceTimingContext } from './timingWitnesses';

/** Resolve independent evidence before a loaded song can reach display or playback.
 * The optional migration hash remains separate from exact timing admission. */
export async function loadLegacyPsalterSource(song: SongbookCatalogSong, loadAbc: () => Promise<{ default: string }>): Promise<SongbookSong> {
  const [{ default: abc }, sourceTimingContext] = await Promise.all([loadAbc(), loadSourceTimingContext(song.id)]);
  let sourceSha256: string | undefined;
  try {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(abc));
    sourceSha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  } catch { /* Without native hashing, display normally and do not infer legacy selection intent. */ }
  const editorialUnderlay = song.id === 'psalter233'
    ? await import('./rollandEditorialUnderlay').then(module => module.psalter233EditorialUnderlay(abc), () => undefined)
    : undefined;
  // RFPA printed #53, verse 5: retain the exact lexical compound in prose.
  const lyricTranscript = lyricTranscriptFromAbc(abc, song.id).map(line =>
    song.id === 'psalter53' && sourceSha256 === '36f5243f15da376eb3aee70bd0da342e2766f2fdf55260935521e5e635b96439' &&
    line.kind === 'underlay' && line.text.startsWith('5.')
      ? { ...line, text: line.text.replace('My dwell-ing-place shall be.', 'My dwell-ing\\-place shall be.') } : line);
  return { ...song, abc, editorialUnderlay, defaultTempo: reviewedTempo(song.id, sourceSha256), sourceTimingContext, sourceSha256, lyricTranscript,
    lyrics: lyricTranscript.map((line) => line.text), rightsNotices: rightsNoticesFromAbc(abc) };
}
