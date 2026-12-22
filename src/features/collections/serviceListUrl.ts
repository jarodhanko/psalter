import { COLLECTION_LIMITS, normalizeSavedSong, type SavedSongList } from './songCollections';

const prefix = '#service=';
const maxFragment = 16000;

export function readSharedServiceList(hash: string): SavedSongList | undefined {
  if (!hash.startsWith(prefix) || hash.length > maxFragment) return undefined;
  try {
    const data: unknown = JSON.parse(decodeURIComponent(hash.slice(prefix.length)));
    if (!Array.isArray(data) || data.length !== 3 || data[0] !== 1
      || typeof data[1] !== 'string' || !data[1].trim() || data[1].length > COLLECTION_LIMITS.name
      || /[\u0000-\u001f\u007f]/.test(data[1]) || !Array.isArray(data[2])
      || !data[2].length || data[2].length > COLLECTION_LIMITS.entries) return undefined;
    const entries = [];
    for (const value of data[2]) {
      const song = normalizeSavedSong(value);
      if (!song) return undefined;
      entries.push({ id: 'shared-row-' + entries.length, song });
    }
    return { id: 'shared-service-list', name: data[1].trim(), entries };
  } catch { return undefined; }
}

export function sharedServiceListUrl(list: SavedSongList, location: Location): string | undefined {
  try {
    const hash = prefix + encodeURIComponent(JSON.stringify([1, list.name, list.entries.map(row => row.song)]));
    if (!readSharedServiceList(hash)) return undefined;
    const url = new URL(location.pathname, location.origin);
    url.hash = hash;
    return url.href;
  } catch { return undefined; }
}
