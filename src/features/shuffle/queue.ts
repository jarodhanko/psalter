import type { SongbookCatalogSong, SongbookSong } from '../../domain/songbook';
import type { SongbookPackage } from '../../domain/songbookPackage';
import { loadVerifiedTopicSource, topicEligible, topicSourceKey, type TopicSourceRef } from '../topics/topicSource';

export type ShuffleVerses = number | 'all';
export const shuffleVerseLimitMs = 180_000;
export const canStartShuffleVerse = (first: number, onset: number, max?: number) => max === undefined || onset - first < max;

/** Count documented stanza identities (typed transcript on the public editions), not the highest stanza number or an unnumbered chorus. */
export function authoredVerseCount(song: SongbookSong & { revisedMusicOnly?: boolean; reviewedUnderlay?: { stanzaNumbers: readonly number[] } }): number {
  if (song.revisedMusicOnly) return 1;
  const rows = song.lyricTranscript?.map(row => row.text) ?? song.lyrics;
  const numbers = new Set(song.reviewedUnderlay?.stanzaNumbers ?? []);
  for (const row of rows) {
    const n = Number(/^\s*(\d+)\./.exec(row)?.[1]);
    if (n > 0 && n <= 1000) numbers.add(n);
  }
  return numbers.size || 1;
}


export function playableDeck(book: Pick<SongbookPackage, 'songs' | 'movedSongs'>, random = Math.random): SongbookCatalogSong[] {
  const moved = new Set(book.movedSongs?.map(item => item.songId));
  const entries = new Map<number, SongbookCatalogSong>();
  for (const song of book.songs) {
    if (song.unavailableReason || (!song.voices.length && !song.lazyPlayable) || moved.has(song.id)) continue;
    const current = entries.get(song.number);
    // An alternate tune in the same catalog slot is not a second song.
    // Psalter 2025 gives each printed lettered setting its own slot.
    if (!current || current.variant && !song.variant) entries.set(song.number, song);
  }
  const deck = [...entries.values()];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** A filtered topic snapshot is exclusive across original book+setting IDs.
 * Exact duplicate editions are represented only once, never a synthetic book. */
export function topicDeck(entries: readonly TopicSourceRef[], random = Math.random) {
  const seenKeys = new Set<string>(), seenSources = new Set<string>();
  const deck = entries.filter(entry => {
    const key = topicSourceKey(entry), hash = entry.sourceSha256;
    if (seenKeys.has(key) || seenSources.has(hash) || !topicEligible(entry.song) ||
        entry.book.movedSongs?.some(move => move.songId === entry.song.id)) return false;
    seenKeys.add(key); seenSources.add(hash); return true;
  });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export type ShuffleStatus = {
  phase: 'idle' | 'loading' | 'playing' | 'done' | 'stopped' | 'error';
  song?: SongbookCatalogSong;
  book?: SongbookPackage;
  position?: number;
  total?: number;
  played: number;
  skipped: number;
  message?: string;
  paused?: boolean;
};
export const emptyShuffle: ShuffleStatus = { phase: 'idle', played: 0, skipped: 0 };

export type ShufflePlan = { song: SongbookSong; count: number; limitMs?: number; key?: string };
export type Upcoming = (offset: number) => Promise<ShufflePlan | undefined>;

export interface ShuffleOutput {
  unlock(): Promise<void>;
  play(song: SongbookSong, signal: AbortSignal, started: () => void, canStart?: () => boolean): Promise<void | false>;
  playAll?(song: SongbookSong, signal: AbortSignal, started: (paused?: boolean) => void, verses: number, limitMs?: number, peek?: Upcoming, key?: string): Promise<void>;
  togglePause?(): void;
  unlockMessage?: string;
  close(): void;
}

function aborted() { return new DOMException('Shuffle canceled', 'AbortError'); }

/** Observe cancellation immediately, even when a fetch cannot be canceled. */
function untilAbort<T>(signal: AbortSignal, action: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(aborted()); return; }
    const cancel = () => reject(aborted());
    signal.addEventListener('abort', cancel, { once: true });
    Promise.resolve().then(() => { if (signal.aborted) throw aborted(); return action(); })
      .then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel));
  });
}

export function createBookShuffle(
  makeOutput: () => ShuffleOutput, publish: (status: ShuffleStatus) => void, random = Math.random,
) {
  type Run = { output: ShuffleOutput; active: AbortController; current: AbortController | null };
  let run: Run | null = null;
  let status = emptyShuffle;
  const show = (next: ShuffleStatus) => { status = next; publish(next); };
  const end = (current: Run) => {
    run = null;
    current.active.abort();
    current.current?.abort();
    current.output.close();
  };
  return {
    get running() { return run !== null; },
    stop(reason = 'Shuffle stopped.') {
      if (run) { end(run); show({ phase: 'stopped', played: status.played, skipped: status.skipped, message: reason }); }
    },
    togglePause() { run?.output.togglePause?.(); },
    skip() { run?.current?.abort(); },
    start(book: SongbookPackage, verses: ShuffleVerses, output = makeOutput, timeLimit?: number | null, topic?: readonly TopicSourceRef[]) {
      if (run) return;
      const deck: { book: SongbookPackage; song: SongbookCatalogSong; sourceSha256?: string }[] = topic ? topicDeck(topic, random) : playableDeck(book, random).map(song => ({book,song}));
      if (!deck.length) { show({ ...emptyShuffle, phase: 'done', message: topic ? 'No playable settings in these topics.' : 'No playable songs in this book.' }); return; }
      let current: Run, unlocked: Promise<void>;
      try {
        current = { output: output(), active: new AbortController(), current: null };
        run = current;
        // Request audio permission in this button's user gesture, not after the first fetch.
        unlocked = current.output.unlock();
        // Also observe failure if Stop wins before the waiter starts.
        void unlocked.catch(() => undefined);
      } catch {
        if (run) end(run);
        show({ ...emptyShuffle, phase: 'error', message: 'This browser could not start shuffle audio.' });
        return;
      }
      show({ ...emptyShuffle, phase: 'loading', total: deck.length });
      void (async () => {
        let played = 0, skipped = 0;
        try {
          await untilAbort(current.active.signal, () => unlocked);
          const limit = timeLimit === null ? undefined : timeLimit ?? (verses === 'all' ? shuffleVerseLimitMs : undefined);
          // The queue alone owns ordering and stanza policy. Native media can
          // look ahead without advancing the score or consuming another draw.
          const plans = new Map<number, Promise<ShufflePlan>>();
          const plan = (index: number) => {
            const cached = plans.get(index);
            if (cached) return cached;
            const load = untilAbort(current.active.signal, async () => {
              const entry = deck[index];
              const song = entry.sourceSha256 ? await loadVerifiedTopicSource({book: entry.book,song: entry.song,sourceSha256: entry.sourceSha256}) : await entry.book.loadSong(entry.song.id);
              if (!song?.abc || song.id !== entry.song.id || song.unavailableReason || !song.voices.length) throw Error('No playable notation');
              const authored = authoredVerseCount(song);
              return { song, count: verses === 'all' ? authored : Math.min(authored, verses), limitMs: limit, key: topic ? topicSourceKey(entry) : undefined };
            });
            plans.set(index, load);
            void load.catch(() => plans.delete(index));
            return load;
          };
          for (const [index, entry] of deck.entries()) {
            plans.delete(index - 1);
            if (run !== current) return;
            const item = new AbortController();
            current.current = item;
            const details = { song: entry.song, book: entry.book, position: index + 1, total: deck.length, played, skipped };
            show({ ...details, phase: 'loading' });
            try {
              const { song, count, key } = await untilAbort(item.signal, () => plan(index));
              const peek: Upcoming = async offset => index + offset < deck.length ? plan(index + offset) : undefined;
              let first: number | undefined;
              const started = (paused = false) => {
                first ??= performance.now();
                if (run === current && !item.signal.aborted) show({ ...details, phase: 'playing', paused });
              };
              const canStart = () => first === undefined || canStartShuffleVerse(first, performance.now(), limit);
              if (current.output.playAll) await untilAbort(item.signal, () => current.output.playAll!(song, item.signal, started, count, limit, peek, key));
              else for (let verse = 0; verse < count && canStart(); verse++) {
                if (await untilAbort(item.signal, () => current.output.play(song, item.signal, started, canStart)) === false) break;
              }
              played++;
            } catch {
              if (run !== current) return;
              skipped++;
            }
          }
          if (run !== current) return;
          end(current);
          show({ phase: 'done', played, skipped, total: deck.length, message: played ? 'Shuffle finished.' : 'No songs could be played.' });
        } catch {
          if (run !== current) return;
          end(current);
          show({ ...emptyShuffle, phase: 'error', message: current.output.unlockMessage || 'Audio is unavailable. Tap Shuffle book to try again.' });
        }
      })();
    },
  };
}
