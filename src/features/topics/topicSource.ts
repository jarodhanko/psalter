import type { SongbookCatalogSong } from '../../domain/songbook';
import type { SongbookPackage } from '../../domain/songbookPackage';

/** An exact source reference shared by browsing and topic-only shuffle. */
export type TopicSourceRef = { book: SongbookPackage; song: SongbookCatalogSong; sourceSha256: string };
export type TopicShuffleScope = { label: string; entries: readonly TopicSourceRef[] };
export const topicSourceKey = (row: Pick<TopicSourceRef, 'book'|'song'>) => `${row.book.id}/${row.song.id}`;
export const topicEligible = (song: SongbookCatalogSong) => !song.unavailableReason && (song.voices.length > 0 || song.lazyPlayable);

export async function loadVerifiedTopicSource(row: TopicSourceRef) {
  const entry = row.book.songs.find(song => song.id === row.song.id && song.number === row.song.number);
  if (!entry || !topicEligible(entry) || row.book.movedSongs?.some(move => move.songId === entry.id)) return undefined;
  const song = await row.book.loadSong(entry.id);
  if (!song || song.id !== entry.id || !topicEligible(song) || !song.voices.length || !song.lyrics.length || song.sourceSha256 !== row.sourceSha256) return undefined;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(song.abc));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2,'0')).join('') === row.sourceSha256 ? song : undefined;
}
