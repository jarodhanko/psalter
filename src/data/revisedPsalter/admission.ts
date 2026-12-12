import admission from './admission.json';

interface ReviewedEntry {
  title: string; tune: string; composer: string; witnesses: readonly string[];
  abcSha256: string; timedSha256: string; meter?: string; coverage?: string;
}
export const reviewedEntries: Readonly<Partial<Record<string, ReviewedEntry>>> = admission.entries;
export const reviewedManifest = {
  canonicalAbcSha256: admission.canonicalAbcSha256,
  generatedArtifactsSha256: admission.generatedArtifactsSha256,
};
