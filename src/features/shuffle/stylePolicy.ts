// These specific hymn editions keep their written accompaniment on every output.
export function keepShuffleAsWritten(id: string) {
  return id === 'hymn-oh_praise-god-from-whom-all-blessings-flow-old-100th'
    || id === 'hymn-oh_our-god-our-help-in-ages-past-st-anne';
}

export function shuffleStyleNotice(actual: string, requested: 'river' | 'chordal') {
  const selected = requested === 'river' ? 'River' : 'Chordal';
  return actual === selected ? selected : `${actual} (instead of ${selected})`;
}
