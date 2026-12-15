import type { SongbookCatalogSong } from '../../domain/songbook';

export default function ClassicTunePicker({ songs, selected, chooseSong, variantLabel }: {
  songs: readonly SongbookCatalogSong[]; selected: string; chooseSong: (song: SongbookCatalogSong) => void; variantLabel: (variant: string) => string;
}) {
  return <fieldset className="variant-picker">
    <legend className="visually-hidden">Tune setting</legend>
    {songs.map((song, index) => <label key={song.id}>
      <input type="radio" name="tune-setting" checked={song.id === selected} onChange={() => chooseSong(song)} />
      <span>{variantLabel(song.variant) || (index === 0 ? 'Primary tune' : `Tune ${index + 1}`)}</span>
    </label>)}
  </fieldset>;
}
