export const voiceName = (id: string, name: string | undefined, index: number) => {
  if (name) return name;
  const normalized = id.toLowerCase();
  if (normalized === 's' || normalized === 't1') return 'Soprano';
  if (normalized === 'a' || normalized === 't2') return 'Alto';
  if (normalized === 't' || normalized === 'b1') return 'Tenor';
  if (normalized === 'b' || normalized === 'b2') return 'Bass';
  if (normalized === 't3') return 'Treble voice 3';
  if (normalized === 'b3') return 'Bass voice 3';
  if (normalized === 't12') return 'Treble voices';
  if (normalized === 'b12') return 'Bass voices';
  return `Voice ${index + 1} (${id})`;
};

export const formatScoreKey = (displayedKey: string) => displayedKey.replace(/^([A-G])([b#])(?=\s|$)/, (_, tonic: string, accidental: string) =>
    tonic + (accidental === 'b' ? '♭' : '♯'));

export const variantLabel = (variant: string) => {
  if (!variant) return '';
  if (/^b$/i.test(variant)) return 'Second tune';
  const tuneNumber = variant.match(/_tune(\d+)/i)?.[1];
  if (tuneNumber) return `Tune ${tuneNumber}`;
  return variant.replace(/^_/, '').replace(/_/g, ' ');
};
