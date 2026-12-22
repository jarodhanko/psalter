import type { SongbookMembershipMove } from '../../domain/songbookPackage';

// These are browsing moves, not source deletions. Keep every generated membership,
// original number, provenance record and recording binding recoverable.
export const traditionalMoves: readonly SongbookMembershipMove[] = [
  { songId: 'hymn-ly_softly-and-tenderly-thompson', number: 16, catalogId: 'H022',
    destination: { bookId: 'christian-hymns-contemporary', number: 74, catalogId: 'B022' } },
  { songId: 'hymn-oh_o-for-a-thousand-tongues-azmon', number: 29, catalogId: 'H042',
    destination: { bookId: 'christian-hymns-contemporary', number: 61, catalogId: 'B040' } },
];
