import type { SongbookCatalogSong, SongbookSearchIndex, SongbookSong } from '../../domain/songbook';
import { listedSongbookSongs } from '../../domain/songbookPackage';
import { revisedSettingNumber, revisedPsalterBookId } from '../../domain/revisedPsalterIdentity';
import { installedSongbooks, loadRevisedSongbook } from '../../songbooks/registry';

export type LibraryEntry = [id: string, number: string, title: string, notice?: string];
export interface LibraryBook {
  entries: LibraryEntry[];
  load(id: string): Promise<SongbookSong | undefined>;
  search(): Promise<SongbookSearchIndex>;
}
export async function openLibraryBook(id: string): Promise<LibraryBook> {
  const book = id === revisedPsalterBookId ? await loadRevisedSongbook()
    : installedSongbooks.find(candidate => candidate.id === id);
  if (!book || book.id !== id || id === 'psalter-1912') throw new Error('Book unavailable');
  const catalog = listedSongbookSongs(book);
  const entries: LibraryEntry[] = catalog.map((item: SongbookCatalogSong) => [
    item.id, revisedSettingNumber(id, item.id, item.number),
    item.title || item.tune || (item.unavailableReason ? 'Unavailable setting' : 'Untitled setting'), item.unavailableReason,
  ]);
  const allowed = new Map(catalog.map(item => [item.id, item]));
  return {
    entries,
    load: async key => {
      const item = allowed.get(key);
      if (!item || item.unavailableReason) return undefined;
      const song = await book.loadSong(key);
      return song?.id === key ? song : undefined;
    },
    search: () => book.loadSearchIndex(),
  };
}
