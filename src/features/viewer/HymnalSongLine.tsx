import type { ReactNode } from 'react';
import type { SongbookCatalogSong } from '../../domain/songbook';

export function HymnalSongLine({ numberLabel, tune, scripture }: {
  numberLabel: string;
  tune?: string;
  scripture: ReactNode;
}) {
  return <div className="hymnal-song-line screen-only">
    <div className="hymnal-identification">
      <span className="eyebrow">{numberLabel}</span>
      {tune && <span className="hymnal-tune"><span className="visually-hidden">Tune </span>{tune}</span>}
    </div>
    {scripture}
  </div>;
}

export function HymnalComposer({ credit }: { credit?: string }) {
  if (!credit) return null;
  const music = credit.match(/\b(?:music(?: and setting)?|tune):\s*(.+)/i);
  const original = music ? music[1].split(/(?:\s*·\s*|\s+)(?:Setting|Harmony):\s*/i, 1)[0] : credit;
  const byline = original.split(/;\s*(?:words|lyrics|text) by\b/i, 1)[0].trim();
  if (!byline || /^(?:words|lyrics|text)(?:\s+by\b|:)/i.test(byline)) return null;
  const label = !music && /[·|;]/.test(byline) ? 'Credits' : 'Music';
  return <p className="hymnal-composer screen-only">
    <span className="hymnal-credit-label">{label}</span>{' '}<span>{byline}</span>
  </p>;
}

export function sharedStanzaTune(choices: readonly SongbookCatalogSong[]) {
  // These two sources carry stanzas 1–3 and 4–6 of the same named tune.
  return choices.length === 2 && choices[0].id === 'psalter64' && choices[1].id === 'psalter64b' ? choices[0].tune : undefined;
}

export function tuneChoiceLabel(choice: SongbookCatalogSong, choices: readonly SongbookCatalogSong[], settingName: (variant: string) => string) {
  if (sharedStanzaTune(choices)) return choice.id === 'psalter64' ? 'Stanzas 1–3' : 'Stanzas 4–6';
  const position = choices.findIndex(setting => setting.id === choice.id);
  const variant = settingName(choice.variant) || (position === 0 ? 'Primary tune' : `Tune ${position + 1}`);
  if (!choice.tune) return variant;
  return choices.some(other => other.id !== choice.id && other.tune === choice.tune) ? `${choice.tune} · ${variant}` : choice.tune;
}

export function HymnalTuneOptions({ choices, selectedId, settingName, choose }: {
  choices: readonly SongbookCatalogSong[];
  selectedId: string;
  settingName: (variant: string) => string;
  choose: (song: SongbookCatalogSong) => void;
}) {
  const sharedTune = sharedStanzaTune(choices);
  return <div className="hymnal-tune-options screen-only" role="radiogroup" aria-label={sharedTune ? `${sharedTune} stanza setting` : 'Tune'}>
    <span className="hymnal-credit-label" aria-hidden="true">{sharedTune ? 'Setting' : 'Tune'}</span>
    <div className="hymnal-tune-segments">
      {choices.map(choice => <label key={choice.id}>
        <input type="radio" name="hymnal-tune" value={choice.id} checked={choice.id === selectedId} onChange={() => choose(choice)} />
        <span>{tuneChoiceLabel(choice, choices, settingName)}</span>
      </label>)}
    </div>
  </div>;
}
