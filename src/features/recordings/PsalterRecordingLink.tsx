import { getPsalterRecordingUrl } from '../../data/psalterRecordings';

export default function PsalterRecordingLink({ bookId, number }: { bookId: string; number: number }) {
  const url = getPsalterRecordingUrl(bookId, number);
  if (!url) return null;
  return <a href={url} target="_blank" rel="noopener noreferrer"
    aria-label="Maria Van Dyke piano arrangement on Spotify (opens in a new tab)">Maria Van Dyke piano arrangement on Spotify</a>;
}
