import { useState } from 'react';
import type { SongbookSong } from '../../domain/songbook';
import type { PublishedStanzaVariant } from '../../domain/publishedStanzaVariant';
import { formatLyricTranscriptLine, type LyricTranscriptLine } from '../../domain/lyricTranscript';

export function TuneCredits({tune, composer, catalog}: {tune: string; composer?: string; catalog?: string}) {
  if (!tune && !composer && !catalog) return null;
  return <section className="song-attribution" aria-label="Tune and credits">
    <h3>Tune &amp; credits</h3>
    {tune && <p className="attribution-tune">{tune}</p>}
    {composer && <p>{composer}</p>}
    {catalog && <p>Original catalog: {catalog}</p>}
  </section>;
}

export function EditionCredits({song, publishedVariant, inSongMenu}: {song: SongbookSong; publishedVariant?: PublishedStanzaVariant; inSongMenu?: boolean}) {
  const provenance = song.provenance;
  if (!provenance) return null;
  const credits = provenance.credits.filter(credit => !inSongMenu || (credit.trim() !== song.tune?.trim() && credit.trim() !== song.composer?.trim()));
  return <details className="source-edition-details">
        <summary>Source edition and attribution</summary>
        <div className="source-edition-content">
        {publishedVariant && <section aria-label="Published verse variant">
          <p>{publishedVariant.info.credits}</p>
          <p>{publishedVariant.info.rights}</p>
          {publishedVariant.info.sourceUrls.map((url, index) => <p key={url}><a href={url} target="_blank" rel="noreferrer">Verse 4 source {index + 1}</a></p>)}
          <p>The following credits describe the retained Open Hymnal source setting; verse 4 uses the published variant credited above.</p>
        </section>}
        {typeof provenance.catalogRecord.title === 'string' && provenance.catalogRecord.title !== song.title && <p>Original catalog title: {provenance.catalogRecord.title}. This catalog wording may describe a different recording or arrangement.</p>}
        {credits.map((credit, index) => <p key={'credit-'+index}>{credit}</p>)}
        {provenance.sourceUrls.length > 0 && <div className="source-edition-links">
          {provenance.sourceUrls.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer">Source {index + 1}</a>)}
        </div>}
        <p>{provenance.territory}</p>
        {[...provenance.editionNotes, ...provenance.changes].map((note, index) => <p key={'edition-'+index}>{note}</p>)}
        </div>
      </details>;
}

// Both reading styles use the edition's projected words, including any
// deliberate omissions. Print has a separate, verse-selected transcript.
export function SongReading({ title, lyrics, printed, collapsible, visibleReading, desktop }: {
  title: string;
  lyrics: readonly LyricTranscriptLine[];
  printed: boolean;
  collapsible: boolean;
  visibleReading: readonly LyricTranscriptLine[];
  desktop?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!lyrics.length) return desktop ? <p>No lyrics to display for these settings.</p> : null;
  const paragraphs = (lines: readonly LyricTranscriptLine[]) => lines.map((line, index) => <p key={index}>{formatLyricTranscriptLine(line)}</p>);
  if (desktop) return <section className="lyrics-transcript desktop-lyrics-transcript" aria-label={`Lyrics transcript for ${title}`}>{paragraphs(lyrics)}</section>;
  const summary = printed && visibleReading.length < lyrics.length;
  return <section className={`lyrics-transcript${collapsible ? ' print-duplicate-lyrics' : ''}`} aria-label={`Lyrics transcript for ${title}`}>
    {summary ? <>
      <details className="lyrics-transcript-disclosure" onToggle={event => setExpanded(event.currentTarget.open)}>
        <summary>{expanded ? 'Hide full lyrics' : 'Show full lyrics'}</summary>
        {expanded && paragraphs(lyrics)}
      </details>
      {!expanded && paragraphs(visibleReading)}
    </> : <>
      <h2>{printed ? 'Full lyrics' : 'Lyrics transcript'}</h2>
      {collapsible ? <details className="lyrics-transcript-disclosure"><summary>Show full lyrics</summary>{paragraphs(lyrics)}</details> : paragraphs(lyrics)}
    </>}
  </section>;
}
