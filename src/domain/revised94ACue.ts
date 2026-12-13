/** Final, independently reviewed revised 94A, not the historical setting #253.
 * Verify exact canonical input before opting into its printed but silent lane. */
export function isReviewed94ACue(songId: string | undefined, abc: string): boolean {
  if (songId !== '94A' || abc.length !== 3290) return false;
  let hash = 14695981039346656037n;
  for (let i = 0; i < abc.length; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(abc.charCodeAt(i))) * 1099511628211n);
  return hash === 0x0304f66ec5a99352n;
}
