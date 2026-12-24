import type { TopicShuffleScope } from './features/topics/topicSource';
import { FormEvent, type KeyboardEvent, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { SongbookCatalogSong, SongbookSearchIndex, SongbookSong, SongVoice } from './domain/songbook';
import { listedSongbookSongs, type SongbookPackage } from './domain/songbookPackage';
import { isRevisedSettingCode, revisedPsalterBookId, revisedSettingNumber } from './domain/revisedPsalterIdentity';
import { variantLabel } from './domain/scoreLabels';
import { getInstalledSongbook, installedSongbooks, loadRevisedSongbook } from './songbooks/registry';
import { useScreenWakeLock } from './features/pwa/useScreenWakeLock';
import { ViewerDrawer } from './features/viewer/ViewerDrawer';
import { needsScreenAdapters } from './features/viewer/screenAdapterCatalog';
import { ScorePending } from './features/viewer/ScorePending';
import { NumberNavigation, NavigationArrow, type NumberFavorite } from './features/viewer/NumberNavigation';
import type { DrawerSection } from './features/viewer/ViewerDrawer';
import { readSharedServiceList } from './features/collections/serviceListUrl';
import { useSongCollections } from './features/collections/useSongCollections';
import { COLLECTION_LIMITS, normalizeSavedSong, resolveSavedSong, sameResolvedSong, type SavedSongSelection, type SavedSongList } from './features/collections/songCollections';
import { clearSharedViewerSettings, createShareUrl, readSharedViewerSettings, readSongLocation } from './features/sharing/shareUrl';
import { settingsForSongNavigation, type ViewerSettings } from './features/sharing/viewerSettings';
import { newSearchKey, parseTypedNumber, readSearchSession, replaceSearchSession, searchHistoryState, type SearchSession } from './features/search/searchHistory';
import { PrintedHymnalContext } from './features/viewer/PrintedHymnalContext';
import { TuneCredits } from './features/viewer/SongReading';
import { HymnalComposer, HymnalSongLine, HymnalTuneOptions, sharedStanzaTune, tuneChoiceLabel } from './features/viewer/HymnalSongLine';
import { BookmarkIcon } from './features/viewer/BookmarkIcon';
import { experimentalPrintEnabled, previewRendererEnabled, selectPreviewRenderer, usePreviewRenderer } from './features/viewer/previewRenderer';
import './App.css';
import './printedHymnal.css';

const PsalmReader = lazy(() => import('./features/psalms/PsalmReader').then(module => ({ default: module.PsalmReader })).catch(() => ({
  default: () => <p role="alert">Unable to load the Psalm reader.</p>,
})));
const TopicsPanel = lazy(() => import('./features/topics/TopicsPanel').then(module => ({ default: module.TopicsPanel })));
const CollectionsPanel = lazy(() => import('./features/collections/CollectionsPanel').then(module => ({ default: module.CollectionsPanel })));
const BookShuffle = lazy(() => import('./features/shuffle/BookShuffle').then(module => ({ default: module.BookShuffle })));
const BookShelf = lazy(() => import('./features/viewer/BookShelf'));
const ServiceBooklet = lazy(() => import('./features/booklet/ServiceBooklet').then(module => ({ default: module.ServiceBooklet })));
type Viewer = typeof import('./features/viewer/ScoreViewer').ScoreViewer;
const loadScore = (book: SongbookPackage, id: string) =>
  Promise.all([book.loadSong(id), import('./features/viewer/ScoreViewer'),
    needsScreenAdapters(id) && import('./features/viewer/screenAdapters')]);
// The worker and proof fetch can start without waiting for abcjs and tracking.
const warmScore = (id: string) => import('./features/viewer/previewEngraverPool')
  .then(module => module.warmPreview(id)).catch(() => {});
// Recording catalogs are only needed when the footer is visible. A missing
// optional link chunk must not take the score offline with it.
const missingLink = () => ({ default: () => null });
const PsalterRecordingLink = lazy(() => import('./features/recordings/PsalterRecordingLink').catch(missingLink));
const HymnRecordingLink = lazy(() => import('./features/recordings/HymnRecordingLink').then(module => ({ default: module.HymnRecordingLink })).catch(missingLink));
const desktopMenuQuery = 'screen and (min-width: 75rem)';
const desktopReaderQuery = 'screen and (min-width: 100rem) and (min-height: 55rem)';
const printedCodeOrder = new Intl.Collator('en', { numeric: true }).compare;

interface AppSelection {
  songbook: SongbookPackage;
  song: SongbookCatalogSong;
  settings?: ViewerSettings;
  preferences?: NavigationPreferences;
  warning?: string;
  notice?: string;
  unavailableCode?: string;
}

interface NavigationPreferences {
  settings: ViewerSettings;
  voices: readonly SongVoice[];
}

const selectionFromLocation = (preferences?: NavigationPreferences): AppSelection => {
  const route = readSongLocation(window.location.search, installedSongbooks);
  const fallbackBook = getInstalledSongbook();
  const fallback = { songbook: fallbackBook, song: fallbackBook.select(fallbackBook.range.first)! };
  if (route.status === 'invalid') return { ...fallback, warning: `${route.reason} Showing the first Psalter selection.` };
  if (route.status === 'unavailable') return { songbook:route.songbook, song:route.songbook.songs[0], unavailableCode:route.code };
  const selection = route.status === 'valid' ? { songbook: route.songbook, song: route.song, notice: route.notice } : fallback;
  const shared = readSharedViewerSettings(window.location.search);
  // The current history entry may contain choices made after its original URL
  // was opened. Reuse them only for this exact book, number, and setting.
  const historyEntry = window.history.state?.psalterViewer;
  const saved = historyEntry?.version === 1 ? normalizeSavedSong(historyEntry.selection) : undefined;
  const savedDestination = saved && resolveSavedSong(saved, installedSongbooks);
  const historySettings = shared.status !== 'invalid' && savedDestination?.songbook.id === selection.songbook.id
    && savedDestination.song.id === selection.song.id && savedDestination.song.number === selection.song.number ? saved?.settings : undefined;
  const settings = historySettings ?? (shared.status === 'valid' ? shared.settings : undefined);
  // Ordinary history navigation keeps the current preferences. Explicit shared
  // or saved settings still belong to their destination and take precedence.
  return { ...selection, settings, preferences: shared.status === 'none' ? preferences : undefined,
    warning: shared.status === 'invalid' ? shared.reason : undefined };
};

const normalize = (value: string) =>
  value.toLowerCase().normalize('NFKD').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, ' ').trim();

// A standalone scripture abbreviation uses the same index lookup as “Psalm 23”.
// Leave phrases, titles and the text in the search box untouched.
const normalizeSearchQuery = (value: string) => normalize(value).replace(/^ps ([0-9]{1,3})$/, 'psalm $1');

const unmodifiedSearchKey = (event: KeyboardEvent<HTMLElement>) =>
  !event.nativeEvent.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;


function writeLocation(songbook: SongbookPackage, song: SongbookCatalogSong, settings?: ViewerSettings, search?: SearchSession, replace = false) {
  const url = settings ? new URL(createShareUrl(window.location.href,
    { bookId: songbook.id, number: song.number, songId: song.id }, settings)) : new URL(window.location.href);
  if (!settings) clearSharedViewerSettings(url);
  url.searchParams.set('book', songbook.id);
  url.searchParams.set('number', revisedSettingNumber(songbook.id, song.id, song.number));
  url.searchParams.set('tune', song.id);
  if (url.href !== window.location.href || search) window.history[replace ? 'replaceState' : 'pushState'](searchHistoryState(undefined, search), '', url);
}

const DisplaySettings = lazy(() => import('./features/viewer/DisplaySettings'));

const placeholder = (text: string) => <p className="notice" role="status">{text}</p>;

// Start only the requested score, in parallel with React building the two
// book rails. Share the same promise with mount; a failed request is still
// handled by the viewer, and an unavailable setting remains a notice only.
export function openScore(selection = selectionFromLocation()) {
  const { songbook, song, unavailableCode } = selection;
  if (unavailableCode || song.unavailableReason) return { selection };
  const loading = loadScore(songbook, song.id);
  void loading.catch(() => {});
  if (previewRendererEnabled()) void warmScore(song.id);
  return { selection, loading };
}

export default function App({ opening, onUpdateFooterTarget, onUpdatePromptTarget }: {
  opening: ReturnType<typeof openScore>;
  onUpdateFooterTarget?: (node: HTMLDivElement | null) => void;
  onUpdatePromptTarget?: (node: HTMLDivElement | null) => void;
}) {
  const experimentalRenderer = usePreviewRenderer();
  const linkedNumberTrack = useRef<HTMLDivElement | null>(null);
  const screenWakeStatus = useScreenWakeLock();
  const [selection, setSelection] = useState<AppSelection>(opening.selection);
  const firstLoad = useRef<typeof opening | undefined>(opening);
  const navigationPreferences = useRef<NavigationPreferences | undefined>(undefined);
  const { songbook, song: selectedSong } = selection;
  const [footerOpen, setFooterOpen] = useState(false);
  const isPsalter = songbook.id === 'psalter-1912';
  const isRevised = songbook.id === revisedPsalterBookId;
  const settingCode = selection.unavailableCode ?? revisedSettingNumber(songbook.id, selectedSong.id, selectedSong.number);
  const heldNotice = isRevised ? selection.unavailableCode ? 'This setting is not yet in this partial book.' : selectedSong.unavailableReason : undefined;
  const hasNumberLabel = isPsalter || isRevised;
  // The shipped HTML keeps its discovery title and metadata. In the viewer,
  // use the selected catalog row so the tab updates before notation loads.
  const tabSongTitle = selection.unavailableCode ? 'Setting not yet available' : selectedSong.title?.trim();
  const tabBookTitle = isPsalter ? `Psalter ${settingCode} (1912)` : isRevised
    ? `Psalter 2025 ${settingCode}` : songbook.displayName;
  const tabTune = !heldNotice && selectedSong.variant && selectedSong.tune ? ` · ${selectedSong.tune}` : '';
  const tabTitle = tabSongTitle ? hasNumberLabel ? `${tabBookTitle}: ${tabSongTitle}${tabTune}`
    : `${tabSongTitle} · ${tabBookTitle}` : tabBookTitle;
  useEffect(() => { document.title = `${tabTitle} | Old Psalter`; }, [tabTitle]);
  const listedSongs = useMemo(() => {
    const songs = listedSongbookSongs(songbook);
    return isRevised ? [...songs].sort((left, right) => printedCodeOrder(left.id, right.id)) : songs;
  }, [songbook, isRevised]);
  const revisedEntries = useMemo(() => isRevised ? listedSongs.map(song => ({ label: song.id, restricted: !!song.unavailableReason })) : undefined, [isRevised, listedSongs]);
  const revisedPosition = isRevised ? listedSongs.findIndex(song => printedCodeOrder(song.id, settingCode) >= 0) : -1;
  const revisedSlot = revisedPosition < 0 ? listedSongs.length : revisedPosition + 1;
  const revisedNeighbors = isRevised && selection.unavailableCode ? {
    previous: revisedPosition < 0 ? listedSongs.length : revisedPosition || undefined,
    next: revisedPosition < 0 ? undefined : revisedPosition + 1,
  } : undefined;
  const hymnsByTitle = useMemo(() => hasNumberLabel ? [] : [...listedSongs].sort((left, right) =>
    (left.title ?? '').localeCompare(right.title ?? '', 'en', { sensitivity: 'base', numeric: true }) || left.id.localeCompare(right.id)), [listedSongs, hasNumberLabel]);
  const hymnIndex = hymnsByTitle.findIndex(song => song.id === selectedSong.id);
  const previousHymn = hymnsByTitle[hymnIndex - 1];
  const nextHymn = hymnsByTitle[hymnIndex + 1];
  const [loadedSelection, setLoadedSelection] = useState<{ songbook: SongbookPackage; song: SongbookSong; ScoreViewer: Viewer }>();
  const ScoreViewer = loadedSelection?.ScoreViewer;
  const loadedSong = !heldNotice && loadedSelection?.songbook === songbook && loadedSelection.song.id === selectedSong.id
    ? loadedSelection.song : undefined;
  const [loadError, setLoadError] = useState('');
  const lastReadyBook = useRef<string | undefined>(undefined);
  const [bookError, setBookError] = useState('');
  const [revisedReady, setRevisedReady] = useState(() => installedSongbooks.some(book => book.id === revisedPsalterBookId));
  const collections = useSongCollections();
  const [viewerRevision, setViewerRevision] = useState(0);
  const [currentSnapshot, setCurrentSnapshot] = useState<{ viewer: string; song: SavedSongSelection }>();
  const [booklet, setBooklet] = useState<SavedSongList | undefined>(() => readSharedServiceList(window.location.hash));
  const viewerIdentity = `${viewerRevision}:${songbook.id}:${selectedSong.id}`;
  const activeViewer = useRef(viewerIdentity);
  activeViewer.current = booklet ? '' : viewerIdentity;
  const recordedVisit = useRef<{ viewer: string; snapshot: string; openedAt: number } | undefined>(undefined);
  const [searchSession, setSearchSession] = useState<SearchSession | undefined>(() => readSearchSession(window.history.state, songbook.id));
  const query = searchSession?.query ?? '';
  const searchSessionRef = useRef(searchSession);
  // Keep the final scroll even if Back/Forward interrupts a throttled write.
  const searchSnapshots = useRef(new Map<string, SearchSession>());
  const searchInputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const pendingSearchRestore = useRef<SearchSession | undefined>(searchSession?.view === 'results' ? searchSession : undefined);
  const setSearch = (next: SearchSession | undefined) => {
    searchSessionRef.current = next;
    setSearchSession(next);
  };
  const snapshotSearch = (focusedSongId?: string) => {
    const current = searchSessionRef.current;
    if (!current) return undefined;
    return current.view === 'results' ? { ...current, pageScroll: window.scrollY,
      resultScroll: resultsRef.current?.scrollTop ?? 0, focusedSongId: focusedSongId ?? current.focusedSongId } : current;
  };
  const updateQuery = (value: string) => {
    pendingSearchRestore.current = undefined;
    const next: SearchSession | undefined = value.trim() ? { version: 1, key: newSearchKey(), bookId: songbook.id, query: value,
      view: 'results', pageScroll: window.scrollY, resultScroll: 0 } : undefined;
    // Editing an open song starts a fresh results visit; ordinary keystrokes do
    // not create a history entry each. Keep the viewer's current settings intact.
    if (searchSessionRef.current?.view === 'song' && next) {
      window.history.pushState(searchHistoryState(window.history.state, next), '', window.location.href);
    } else replaceSearchSession(next);
    setSearch(next);
    setSearchError('');
    setNumberError('');
    if (resultsRef.current) resultsRef.current.scrollTop = 0;
  };
  const returnToResults = () => {
    const current = searchSessionRef.current;
    if (!current || current.bookId !== songbook.id) return;
    const next: SearchSession = { ...current, view: 'results' };
    // Explicitly reopen these local results; never blindly leave the app with
    // history.back() when the previous entry may be an external/direct link.
    window.history.pushState(searchHistoryState(window.history.state, next), '', window.location.href);
    pendingSearchRestore.current = next;
    setSearch(next);
  };
  const [searchIndex, setSearchIndex] = useState<{ songbookId: string; index: SongbookSearchIndex }>();
  const [searchError, setSearchError] = useState('');
  const [numberError, setNumberError] = useState('');
  const [psalmOpen, setPsalmOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [desktopMenu, setDesktopMenu] = useState(() => window.matchMedia(desktopMenuQuery).matches);
  const [desktopReader, setDesktopReader] = useState(() => window.matchMedia(desktopReaderQuery).matches);
  const [readingTarget, setReadingTarget] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => { if (readingTarget) readingTarget.scrollTop = 0; }, [readingTarget, songbook.id, selectedSong.id]);
  const [drawerFocusRequest, requestDrawerFocus] = useState(0);
  const menuVisible = desktopMenu || drawerOpen;
  const modalMenuOpen = !desktopMenu && drawerOpen;
  useEffect(() => {
    const media = window.matchMedia(desktopMenuQuery);
    const reader = window.matchMedia(desktopReaderQuery);
    let wasDesktop = media.matches, wasReader = reader.matches;
    let lostPaneFocus = false;
    const disappearing = (target: EventTarget | null) => target instanceof Element &&
      ((wasReader && !reader.matches && target.closest('.desktop-reading')) ||
       (wasDesktop && !media.matches && target.closest('.viewer-drawer')) ||
       (!wasDesktop && media.matches && target.closest('.menu-toggle, .library-toggle')));
    // Some browsers blur CSS-hidden controls before delivering matchMedia change.
    // Track only a focus loss during that exact breakpoint crossing.
    const rememberBlur = (event: FocusEvent) => {
      if (!event.relatedTarget && disappearing(event.target)) lostPaneFocus = true;
    };
    const clearBlur = () => { lostPaneFocus = false; };
    const restoreFocus = () => {
      const active = document.activeElement;
      const restore = disappearing(active) || (active === document.body && lostPaneFocus);
      lostPaneFocus = false;
      if (restore) requestAnimationFrame(() => {
        if (document.activeElement !== document.body && document.activeElement !== active) return;
        const target = media.matches ? scoreHeadingRef.current : document.querySelector<HTMLElement>('.menu-toggle');
        target?.focus({ preventScroll: true });
      });
    };
    const syncReader = () => {
      restoreFocus();
      wasReader = reader.matches;
      setDesktopReader(reader.matches);
    };
    const sync = () => {
      restoreFocus();
      wasDesktop = media.matches;
      if (media.matches) setDrawerOpen(false);
      setDesktopMenu(media.matches);
    };
    document.addEventListener('focusout', rememberBlur);
    document.addEventListener('focusin', clearBlur);
    media.addEventListener('change', sync);
    reader.addEventListener('change', syncReader);
    sync(); syncReader();
    return () => {
      document.removeEventListener('focusout', rememberBlur);
      document.removeEventListener('focusin', clearBlur);
      media.removeEventListener('change', sync);
      reader.removeEventListener('change', syncReader);
    };
  }, []);
  const [drawerSection, setDrawerSection] = useState<DrawerSection>(() => desktopReader ? 'library' : 'settings');
  const drawerOpener = useRef<HTMLElement | null>(null);
  const stopShuffle = useRef<(() => void) | null>(null);
  const restoreDrawerPosition = useRef(true);
  const closeDrawer = (restore = true) => { restoreDrawerPosition.current = restore; setDrawerOpen(false); };
  const openDrawer = (section: DrawerSection, opener: HTMLElement) => {
    pageTurn.current?.cancel();
    drawerOpener.current = opener; restoreDrawerPosition.current = true;
    setDrawerSection(section);
    if (desktopReader && section === 'settings') requestAnimationFrame(() => document.getElementById('desktop-settings-tab')?.focus());
    else if (desktopMenu) requestDrawerFocus(value => value + 1);
    else setDrawerOpen(true);
    if (section === 'library') setLibraryVisited(true);
  };
  const [libraryVisited, setLibraryVisited] = useState(false);
  const [topicsVisited, setTopicsVisited] = useState(false);
  const [libraryPane, setLibraryPane] = useState<'books'|'topics'|'favorites'|'lists'>('books');
  const [collectionsVisited, setCollectionsVisited] = useState(false);
  const chooseLibraryPane = (pane: typeof libraryPane) => {
    setLibraryPane(pane);
    if (pane === 'topics') { setTopicsVisited(true); setLibraryVisited(true); }
    if (pane === 'favorites' || pane === 'lists') { setCollectionsVisited(true); setLibraryVisited(true); }
  };
  const [topicShuffle, setTopicShuffle] = useState<TopicShuffleScope>();
  const [shuffleVisited, setShuffleVisited] = useState(false);
  const shuffleDetails = useRef<HTMLDetailsElement>(null);
  const shuffleReveal = useRef<() => void>(() => {});
  useEffect(() => () => shuffleReveal.current(), []);
  const openShuffle = (opener: HTMLButtonElement) => {
    shuffleReveal.current();
    openDrawer('settings', opener);
    setShuffleVisited(true);
    const frame = requestAnimationFrame(() => {
      const details = shuffleDetails.current;
      const summary = details?.querySelector<HTMLElement>('summary');
      const scroller = details?.closest<HTMLElement>(desktopReader ? '#song-settings-pane' : '.viewer-drawer-content');
      if (!details || !summary || !scroller) return;
      details.open = true;
      summary.focus({ preventScroll: true });
      const reveal = () => {
        if (document.activeElement !== summary) return;
        scroller.scrollTop += summary.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8;
      };
      // Lazy score controls and the shuffle controls can expand above/within
      // the destination after the modal opens. Keep the anchor in view only
      // while the shortcut's summary retains focus, never after user input.
      const observer = new ResizeObserver(reveal);
      for (const element of [details, details.previousElementSibling, scroller.querySelector('.song-actions-target')]) if (element) observer.observe(element);
      const cleanup = () => {
        observer.disconnect(); window.clearTimeout(timer);
        document.removeEventListener('pointerdown', cleanup, true);
        document.removeEventListener('wheel', cleanup, true);
        document.removeEventListener('keydown', cleanup, true);
        document.removeEventListener('focusin', onFocus);
      };
      const onFocus = (event: FocusEvent) => { if (event.target !== summary) cleanup(); };
      const timer = window.setTimeout(cleanup, 6000);
      document.addEventListener('pointerdown', cleanup, {capture:true, once:true});
      document.addEventListener('wheel', cleanup, {capture:true, once:true});
      document.addEventListener('keydown', cleanup, {capture:true, once:true});
      document.addEventListener('focusin', onFocus);
      shuffleReveal.current = cleanup;
      reveal();
    });
    shuffleReveal.current = () => cancelAnimationFrame(frame);
  };
  useEffect(() => {
    if (!desktopReader || libraryVisited) return;
    // Do not compete with the first reading surface for network/CPU. The shelf
    // is already usable; saved collections and their catalog follow the score.
    let timer = 0;
    const finish = () => { observer.disconnect(); clearTimeout(fallback); timer = window.setTimeout(() => setLibraryVisited(true), 350); };
    const ready = () => { if (document.querySelector('.score-canvas:not([aria-busy=true]) svg')) finish(); };
    const observer = new MutationObserver(ready);
    const fallback = window.setTimeout(finish, 6000);
    const layout = document.querySelector('.viewer-layout');
    if (layout) observer.observe(layout, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy'] });
    ready();
    return () => { observer.disconnect(); clearTimeout(fallback); clearTimeout(timer); };
  }, [desktopReader, libraryVisited]);
  const [settingsTarget, setSettingsTarget] = useState<HTMLDivElement | null>(null);
  const [drawerPlaybackTarget, setDrawerPlaybackTarget] = useState<HTMLDivElement | null>(null);
  const [focusScoreHeading, setFocusScoreHeading] = useState(false);
  const scoreHeadingRef = useRef<HTMLHeadingElement>(null);
  const [actionsTarget, setActionsTarget] = useState<HTMLDivElement | null>(null);
  const [addToListFocusRequest, setAddToListFocusRequest] = useState(0);
  const [collectionNotice, setCollectionNotice] = useState('');
  const [swipeHost, setSwipeHost] = useState<HTMLElement | null>(null);
  const pageTurn = useRef<ReturnType<typeof import('./features/viewer/scoreSwipe').bindScoreSwipe> | undefined>(undefined);
  const swipeAction = useRef<(direction: number) => void>(() => undefined);
  useEffect(() => {
    if (!libraryVisited || revisedReady) return;
    let active = true;
    void loadRevisedSongbook().then(() => { if (active) setRevisedReady(true); }).catch(() => {});
    return () => { active = false; };
  }, [libraryVisited, revisedReady]);

  useEffect(() => {
    let active = true;
    setLoadedSelection(undefined);
    setLoadError('');
    const initial = firstLoad.current;
    firstLoad.current = undefined;
    if (heldNotice) return;
    // Fetch the viewer in parallel with the notation. Mount them together so
    // a second Suspense fallback cannot delay showing an already-ready score.
    void (initial?.loading && initial.selection.song.id === selectedSong.id && initial.selection.songbook === songbook
      ? initial.loading : loadScore(songbook, selectedSong.id))
      .then(([song, { ScoreViewer }]) => {
        if (!active) return;
        const matching = song?.id === selectedSong.id ? song : undefined;
        setLoadedSelection(matching ? { songbook, song: matching, ScoreViewer } : undefined);
        if (matching) lastReadyBook.current = songbook.id;
        else setLoadError('This score could not be found in the installed songbook.');
      })
      .catch(() => {
        if (active) setLoadError('This score could not be loaded. Try again or reinstall the latest app version.');
      });
    return () => { active = false; };
  }, [selectedSong.id, songbook.id, heldNotice]);

  // Warm only the selected score's proof pack. Never wait on this hint:
  // the engraver still verifies it and owns the Standard fallback.
  useEffect(() => {
    if (!experimentalRenderer || heldNotice) return;
    void warmScore(selectedSong.id);
  }, [experimentalRenderer, selectedSong.id, heldNotice]);

  useEffect(() => {
    if (!normalize(query) || searchIndex?.songbookId === songbook.id || searchError) return;
    let active = true;
    void songbook.loadSearchIndex()
      .then((index) => { if (active) setSearchIndex({ songbookId: songbook.id, index }); })
      .catch(() => { if (active) setSearchError('Search is unavailable until the local index finishes loading.'); });
    return () => { active = false; };
  }, [query, searchError, searchIndex, songbook]);

  useEffect(() => {
    const previousScrollRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const restoreLocation = () => {
      pageTurn.current?.cancel();
      stopShuffle.current?.();
      const leavingSearch = searchSessionRef.current;
      if (leavingSearch?.view === 'results' && !pendingSearchRestore.current) searchSnapshots.current.set(leavingSearch.key, leavingSearch);
      const nextSelection = selectionFromLocation(navigationPreferences.current);
      setSelection(nextSelection);
      setViewerRevision(value => value + 1);
      setCurrentSnapshot(undefined);
      setBooklet(readSharedServiceList(window.location.hash));
      const historySearch = readSearchSession(window.history.state, nextSelection.songbook.id);
      const cachedSearch = historySearch && searchSnapshots.current.get(historySearch.key);
      const restoredSearch = historySearch && cachedSearch ? { ...cachedSearch, view: historySearch.view } : historySearch;
      pendingSearchRestore.current = restoredSearch?.view === 'results' ? restoredSearch : undefined;
      setSearch(restoredSearch);
      setNumberError('');
      setCollectionNotice('');
      setSearchIndex(undefined);
      setSearchError('');
      setPsalmOpen(false);
      closeDrawer(false);
      setFocusScoreHeading(restoredSearch?.view !== 'results');
    };
    window.addEventListener('popstate', restoreLocation);
    return () => {
      window.removeEventListener('popstate', restoreLocation);
      window.history.scrollRestoration = previousScrollRestoration;
    };
  }, []);

  useEffect(() => {
    if (!focusScoreHeading) return;
    scoreHeadingRef.current?.focus();
    setFocusScoreHeading(false);
  }, [focusScoreHeading, selectedSong.id]);

  useEffect(() => {
    if (searchSession?.view !== 'results') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const recordScroll = () => {
      const current = searchSessionRef.current;
      if (current?.view !== 'results' || pendingSearchRestore.current) return;
      searchSessionRef.current = { ...current, pageScroll: window.scrollY, resultScroll: resultsRef.current?.scrollTop ?? 0 };
      // Never replace history on every animation frame: some browsers impose
      // history-write rate limits. One trailing snapshot per 500ms is enough.
      if (timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        const latest = searchSessionRef.current;
        if (latest?.view === 'results' && latest.key === current.key) replaceSearchSession(latest);
      }, 500);
    };
    window.addEventListener('scroll', recordScroll, { passive: true });
    const resultsHost = resultsRef.current;
    resultsHost?.addEventListener('scroll', recordScroll, { passive: true });
    return () => { clearTimeout(timer); window.removeEventListener('scroll', recordScroll); resultsHost?.removeEventListener('scroll', recordScroll); };
  }, [searchSession?.view, query]);

  const captureSettings = useCallback((settings: ViewerSettings) => {
    if (!loadedSong || activeViewer.current !== viewerIdentity) return;
    navigationPreferences.current = { settings, voices: loadedSong.voices };
    const next: SavedSongSelection = { bookId: songbook.id, songId: loadedSong.id, number: loadedSong.number,
      title: loadedSong.title || `${songbook.shortName} ${loadedSong.number}`, bookName: songbook.shortName, settings };
    setCurrentSnapshot(current => current?.viewer === viewerIdentity && JSON.stringify(current.song) === JSON.stringify(next)
      ? current : { viewer: viewerIdentity, song: next });
    // Keep browser Back/Forward faithful without making a history entry for
    // every slider movement, or replacing an unsupported link's warning URL.
    try {
      const state = window.history.state;
      const previous = state?.psalterViewer;
      if (previous?.version !== 1 || JSON.stringify(previous.selection) !== JSON.stringify(next)) {
        window.history.replaceState({ ...(state && typeof state === 'object' && !Array.isArray(state) ? state : {}),
          psalterViewer: { version: 1, selection: next } }, '', window.location.href);
      }
    } catch { /* Saving a song still works if the browser restricts history state. */ }
  }, [loadedSong, songbook, viewerIdentity]);
  const currentSelection = currentSnapshot?.viewer === viewerIdentity && currentSnapshot.song.bookId === songbook.id
    && currentSnapshot.song.songId === selectedSong.id ? currentSnapshot.song : undefined;
  useEffect(() => {
    if (!currentSelection) return;
    const snapshot = JSON.stringify(currentSelection);
    const previous = recordedVisit.current;
    const newVisit = previous?.viewer !== viewerIdentity;
    if (!newVisit && previous.snapshot === snapshot) return;
    const openedAt = newVisit ? Date.now() : previous.openedAt;
    recordedVisit.current = { viewer: viewerIdentity, snapshot, openedAt };
    // Keep later edits when reopening a recent song, but honor an explicit
    // clear in this visit (including a clear received from another tab).
    if (!newVisit && !collections.collections.recent.some(visit => visit.song.bookId === currentSelection.bookId
      && visit.song.songId === currentSelection.songId)) return;
    collections.dispatch({ type: 'recent/open', song: currentSelection, now: openedAt });
  }, [currentSelection, viewerIdentity, collections.collections.recent, collections.dispatch]);

  const results = useMemo(() => {
    const needle = normalizeSearchQuery(query);
    if (!needle) return [];
    const exactNumber = Number(needle);
    const bookSearchIndex = searchIndex?.songbookId === songbook.id ? searchIndex.index : undefined;
    if (!bookSearchIndex) return [];
    const scripturePsalm = songbook.id === 'psalter-1912' ? /^psalm ([1-9][0-9]{0,2})$/.exec(needle) : null;
    if (scripturePsalm && Number(scripturePsalm[1]) <= 150) {
      return listedSongs.filter(song => song.psalmNumber === Number(scripturePsalm[1])).slice(0, 30);
    }
    return listedSongs
      .filter((song) => (!isRevised && Number.isInteger(exactNumber) && exactNumber === song.number) || bookSearchIndex[song.id]?.includes(needle))
      .slice(0, 30);
  }, [query, searchIndex, songbook, listedSongs, isRevised]);

  const chooseSong = (song: SongbookCatalogSong, {
    nextSongbook = songbook, settings, fromResults = false, notice, focusHeading = true, shuffle, swipe = shuffle,
  }: { nextSongbook?: SongbookPackage; settings?: ViewerSettings; fromResults?: boolean; notice?: string; focusHeading?: boolean; swipe?: boolean; shuffle?: boolean } = {}) => {
    if (!shuffle) stopShuffle.current?.();
    const commit = () => {
      const previousSearch = snapshotSearch(fromResults ? song.id : undefined);
      if (previousSearch) searchSnapshots.current.set(previousSearch.key, previousSearch);
      replaceSearchSession(previousSearch);
      const nextSearch = previousSearch?.bookId === nextSongbook.id ? { ...previousSearch, view: 'song' as const } : undefined;
      pendingSearchRestore.current = undefined;
      if (nextSongbook.id !== songbook.id) {
        setSearchIndex(undefined);
        setSearchError('');
      }
      setSelection({ songbook: nextSongbook, song, settings, notice,
        preferences: settings === undefined ? navigationPreferences.current : undefined });
      setViewerRevision(value => value + 1);
      setCurrentSnapshot(undefined);
      setBooklet(undefined);
      setSearch(nextSearch);
      setNumberError('');
      setCollectionNotice('');
      setPsalmOpen(false);
      closeDrawer(false);
      writeLocation(nextSongbook, song, settings, nextSearch, shuffle);
      // Announce swipe and Shuffle changes without moving focus to the heading.
      setFocusScoreHeading(focusHeading && !swipe);
      const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      // A swipe must finish moving the page before the next stroke can start.
      window.scrollTo({ top: 0, behavior: swipe || swipeHost?.ariaBusy ? 'instant' : prefersReducedMotion ? 'auto' : 'smooth' });
    };
    if (pageTurn.current && nextSongbook === songbook && !fromResults && !drawerOpen && !shuffle &&
        !song.unavailableReason && song.id !== selectedSong.id) {
      // Start the requested download before the browser captures the old page.
      firstLoad.current = openScore({ songbook, song });
      pageTurn.current.turn(commit);
    } else {
      pageTurn.current?.cancel();
      commit();
    }
  };

  const openSavedSong = async (saved: SavedSongSelection) => {
    if (saved.bookId === revisedPsalterBookId) {
      try { await loadRevisedSongbook(); }
      catch { setBookError('Psalter 2025 could not load. Check your connection and try again.'); return; }
    }
    const resolved = resolveSavedSong(saved, installedSongbooks);
    if (resolved) chooseSong(resolved.song, { nextSongbook: resolved.songbook, settings: saved.settings, notice: resolved.notice });
  };
  const openBooklet = (list: SavedSongList) => {
    if (currentSelection) setSelection(current => ({ ...current, settings: currentSelection.settings, preferences: undefined }));
    closeDrawer(false);
    setBooklet(list);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const chooseSongbook = async (songbookId: string) => {
    setBookError('');
    try {
      const nextSongbook = songbookId === revisedPsalterBookId ? await loadRevisedSongbook()
        : installedSongbooks.find(candidate => candidate.id === songbookId);
      const firstSong = nextSongbook?.getEntry(nextSongbook.range.first)?.songs[0];
      if (nextSongbook && firstSong) chooseSong(firstSong, { nextSongbook });
    } catch {
      setBookError('Psalter 2025 could not load. Check your connection and try again.');
    }
  };

  const chooseNumber = (number: number, swipe = false) => {
    if (!Number.isSafeInteger(number)) {
      return;
    }
    const next = songbook.getEntry(songbook.clampNumber(number))?.songs[0];
    if (next) chooseSong(next, { swipe });
  };
  const chooseRevisedSlot = (slot?: number, swipe = false) => {
    const destination = slot && listedSongs[slot - 1];
    if (destination) chooseSong(destination, { swipe });
  };
  const previousRevised = revisedNeighbors ? revisedNeighbors.previous : revisedSlot > 1 ? revisedSlot - 1 : undefined;
  const nextRevised = revisedNeighbors ? revisedNeighbors.next : revisedSlot < listedSongs.length ? revisedSlot + 1 : undefined;

  const handleSearchKeys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'ArrowDown' || !unmodifiedSearchKey(event)) return;
    const first = resultsRef.current?.querySelector<HTMLButtonElement>('.result-card');
    if (first && !numberError) { event.preventDefault(); first.focus(); }
  };

  const handleResultKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!unmodifiedSearchKey(event) || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    const card = (event.target as HTMLElement).closest<HTMLButtonElement>('.result-card');
    if (!card || card.parentElement !== event.currentTarget) return;
    event.preventDefault();
    const sibling = event.key === 'ArrowDown' ? card.nextElementSibling : card.previousElementSibling;
    if (sibling instanceof HTMLButtonElement && sibling.matches('.result-card')) sibling.focus();
    else if (event.key === 'ArrowUp') searchInputRef.current?.focus();
  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const text = query.trim();
    if (!text) {
      setNumberError(isPsalter ? 'Enter a number or search the Psalter.' : 'Search by title, tune, or lyric.');
      return;
    }
    // Only a whole-number submission navigates. “Psalm 23” and other text
    // retain their live results; malformed numeric input never clamps.
    if (isRevised && isRevisedSettingCode(text.toUpperCase()) && /[A-Z]/i.test(text)) {
      const code = text.toUpperCase();
      const found = listedSongs.find(song => song.id === code);
      if (found) chooseSong(found);
      else setNumberError('Setting '+code+' is not yet in this partial book.');
    } else if (isPsalter && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) {
      const number = parseTypedNumber(text, songbook.range.first, songbook.range.last);
      if (number === undefined) {
        setNumberError(`Enter a whole number from ${songbook.range.first} to ${songbook.range.last}.`);
        return;
      }
      chooseNumber(number);
    } else if (searchSessionRef.current?.view === 'song') returnToResults();
  };

  // Keep the 1912 listener on the panel while its selected score changes.
  // A stroke on the newly committed DOM must see the corresponding number.
  useLayoutEffect(() => {
    swipeAction.current = direction => {
      if (booklet) return;
      if (isRevised) {
        chooseRevisedSlot(direction > 0 ? nextRevised : previousRevised, true);
      } else if (isPsalter) chooseNumber(selectedSong.number + direction, true);
      else {
        const next = direction > 0 ? nextHymn : previousHymn;
        if (next) chooseSong(next, { swipe: true });
      }
    };
  });
  useEffect(() => {
    if (!swipeHost || booklet) return;
    let disposed = false;
    // Gesture tracking is independent of rendering and never blocks scrolling.
    void import('./features/viewer/scoreSwipe').then(({ bindScoreSwipe }) => {
      if (!disposed) pageTurn.current = bindScoreSwipe(swipeHost, direction => swipeAction.current(direction));
    }).catch(() => undefined);
    return () => { disposed = true; pageTurn.current?.dispose(); pageTurn.current = undefined; };
  }, [swipeHost, booklet]);

  const entry = songbook.getEntry(selectedSong.number)!;
  const hasCurrentBookSearchIndex = !normalize(query) || searchIndex?.songbookId === songbook.id;
  useEffect(() => {
    const pending = pendingSearchRestore.current;
    if (!pending || searchSession?.view !== 'results' || pending.bookId !== songbook.id || pending.query !== query
      || (!hasCurrentBookSearchIndex && !searchError)) return;
    const frame = requestAnimationFrame(() => {
      if (pendingSearchRestore.current !== pending) return;
      const target = Array.from(resultsRef.current?.querySelectorAll<HTMLButtonElement>('[data-song-id]') ?? [])
        .find(button => button.dataset.songId === pending.focusedSongId);
      (target ?? searchInputRef.current)?.focus({ preventScroll: true });
      if (resultsRef.current) resultsRef.current.scrollTop = pending.resultScroll;
      window.scrollTo({ top: pending.pageScroll, behavior: 'auto' });
      pendingSearchRestore.current = undefined;
    });
    return () => cancelAnimationFrame(frame);
  }, [searchSession, songbook.id, query, hasCurrentBookSearchIndex, searchError, results]);
  // Only an alternate tune changes the meaning of a strip bookmark.
  const selectedAlternate = songbook.getEntry(selectedSong.number)?.songs[0]?.id === selectedSong.id ? undefined : selectedSong;
  const numberFavorites = useMemo(() => {
    if (!isRevised && !isPsalter) return undefined;
    const savedIds = new Map<number, Set<string>>();
    for (const saved of collections.collections.favorites) {
      const destination = resolveSavedSong(saved, installedSongbooks);
      if (!destination || destination.songbook.id !== songbook.id || destination.song.unavailableReason) continue;
      const { id, number } = destination.song;
      const ids = savedIds.get(number) ?? new Set<string>();
      ids.add(id);
      savedIds.set(number, ids);
    }
    const marks = new Map<number, NumberFavorite>();
    for (const [number, ids] of savedIds) {
      const choices = songbook.getEntry(number)?.songs;
      if (!choices?.length) continue;
      const target = number === selectedAlternate?.number ? selectedAlternate : choices[0];
      const filled = ids.has(target.id);
      const names = choices.filter(song => ids.has(song.id)).map(song => tuneChoiceLabel(song, choices, variantLabel)).join(', ');
      const description = choices.length === 1 ? 'Saved to Favorites.'
        : filled ? `Saved to Favorites (${names}).` : `A different ${sharedStanzaTune(choices) ? 'setting' : 'tune'} is saved at this number (${names}).`;
      const slot = isRevised ? listedSongs.findIndex(song => song.number === number) + 1 : number;
      if (slot) marks.set(slot, { filled, description });
    }
    return marks;
  }, [collections.collections.favorites, isPsalter, isRevised, listedSongs, selectedAlternate, songbook]);
  const savedFavorites = currentSelection ? collections.collections.favorites.filter(saved => sameResolvedSong(saved, currentSelection, installedSongbooks)) : [];
  const savedFavorite = savedFavorites.find(saved => saved.bookId === currentSelection?.bookId) ?? savedFavorites[0];
  const duplicateFavoriteLabel = savedFavorites.length > 1 ? `Remove favorite saved in ${savedFavorite.bookName}` : undefined;
  const favorite = !!savedFavorite;
  const favoriteDisabled = !collections.ready || !currentSelection || (!favorite && collections.collections.favorites.length >= COLLECTION_LIMITS.favorites);
  const toggleFavorite = () => {
    if (favoriteDisabled || !currentSelection) return;
    collections.dispatch(savedFavorite ? { type: 'favorite/remove', bookId: savedFavorite.bookId, songId: savedFavorite.songId }
      : { type: 'favorite/add', song: currentSelection });
    setCollectionNotice(savedFavorites.length > 1 ? `Removed the favorite saved in ${savedFavorite.bookName}. Another saved version remains in favorites.`
      : favorite ? 'Removed from favorites.' : 'Added to favorites.');
  };


  if (booklet) return <div className="app-shell booklet-shell">
    <Suspense fallback={placeholder('Loading booklet preview…')}>
      <ServiceBooklet list={booklet} songbooks={installedSongbooks} onClose={() => {
        if (window.location.hash.startsWith('#service=')) {
          const url = new URL(window.location.href);
          url.hash = '';
          window.history.replaceState(window.history.state, '', url);
        }
        setBooklet(undefined); setViewerRevision(value => value + 1); setCurrentSnapshot(undefined); setFocusScoreHeading(true);
      }} />
    </Suspense>
  </div>;

  const tune = loadedSong?.tune || selectedSong.tune || '';
  const composer = loadedSong?.composer || selectedSong.composer;
  const numberLabel = hasNumberLabel ? `${songbook.shortName} ${settingCode}` : songbook.shortName;
  const scoreTitle = selection.unavailableCode ? 'Setting not yet available' : selectedSong.title || (songbook.shortName + ' ' + settingCode);
  const revisedRail = (placement: 'top' | 'bottom') => <NumberNavigation bookName={songbook.shortName} entries={revisedEntries}
    unavailable={revisedNeighbors} first={1} last={listedSongs.length} selected={revisedSlot} favorites={numberFavorites}
    linkedTrack={linkedNumberTrack} placement={placement} onSelect={chooseRevisedSlot} />;
  const readPsalm = selectedSong.psalmNumber && <button className="psalm-toggle" type="button" aria-expanded={psalmOpen}
    aria-label={`${psalmOpen ? 'Hide' : 'Read'} Psalm ${selectedSong.psalmNumber}`}
    aria-controls={psalmOpen ? 'current-psalm' : undefined} onClick={() => setPsalmOpen(open => !open)}>
    {psalmOpen ? 'Hide ' : ''}Psalm {selectedSong.psalmNumber}</button>;
  const footerLinks = <>
        <span>Content from {songbook.displayName}.</span>
        {footerOpen && <Suspense fallback={null}>
          {!isRevised && (isPsalter ? <PsalterRecordingLink bookId={songbook.id} number={selectedSong.number} />
            : <HymnRecordingLink bookId={songbook.id} songId={selectedSong.id} />)}
        </Suspense>}
        {songbook.playlistUrl && <a href={songbook.playlistUrl} target="_blank" rel="noopener noreferrer" aria-label={`${songbook.displayName} on Spotify (opens in a new tab)`}>{songbook.displayName} on Spotify</a>}
        <a href={`${import.meta.env.BASE_URL}THIRD_PARTY_NOTICES.txt`}>Third-party notices</a>
      </>;
  return (
    <PrintedHymnalContext.Provider value={true}>
    <div className="app-shell" data-interface-theme="hymnal" data-desktop-menu={desktopMenu || undefined} data-desktop-reader={desktopReader || undefined}>
      <div className="app-page" inert={modalMenuOpen}>
      {desktopMenu && <nav className="desktop-skip-links screen-only" aria-label="Skip links">
        <a href="#viewer-menu-tabs" onClick={event => {
          event.preventDefault();
          document.querySelector<HTMLButtonElement>('#viewer-menu-tabs button[aria-current]')?.focus();
        }}>Skip to menu</a>
        <a href="#score-title" onClick={event => {
          event.preventDefault();
          scoreHeadingRef.current?.focus();
        }}>Skip to score</a>
        {desktopReader && <a href="#desktop-lyrics-tab" onClick={event => { event.preventDefault(); document.getElementById('desktop-lyrics-tab')?.focus({ preventScroll:true }); }}>Skip to reading and settings</a>}
      </nav>}
      <header className="compact-header">
        <h1 className="visually-hidden">{numberLabel}</h1>
        <div className="compact-header-actions">
        <button className="compact-icon-button menu-toggle" type="button" aria-label="Open score settings" title="Score settings" aria-haspopup="dialog" aria-expanded={drawerOpen && drawerSection !== 'library'} onClick={event => openDrawer('settings', event.currentTarget)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        </button>
        <button className="compact-icon-button library-toggle" type="button" aria-label="Library" title="Library" aria-haspopup="dialog" aria-expanded={drawerOpen && drawerSection === 'library'} onClick={event => openDrawer('library', event.currentTarget)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M3 20h18M5 5h4v15H5zM9 7h4v13H9zM14 6l4-1 3 14-4 1z" /></svg>
        </button>
        </div>
        <form className="compact-search" data-masthead={!query && !numberError || undefined} role="search" onSubmit={submitSearch} noValidate>
          <span className="hymnal-masthead" aria-hidden="true">
            <span><i>Old</i> Psalter</span>
            <span className="hymnal-search-cue">
              <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="8" cy="8" r="6" /><path d="M12 12l6 6" /></svg>
              {hasNumberLabel ? 'Number or search' : 'Search hymns'}
            </span>
          </span>
          <div className="compact-search-fields">
            <label className="visually-hidden" htmlFor="library-search">Search {hasNumberLabel ? songbook.shortName : 'hymns'}</label>
            <input id="library-search" ref={searchInputRef} type="search" onKeyDown={handleSearchKeys} aria-invalid={!!numberError} aria-describedby={`library-search-help${numberError ? ' number-error' : ''}`} placeholder="Search" value={query} onChange={event => updateQuery(event.target.value)} />
            <span id="library-search-help" className="visually-hidden">{isRevised ? 'Enter a setting like 1A, or search by title, tune, or lyric.' : isPsalter ? 'Enter 1–450, or search by scripture, title, tune, composer, or lyric.' : 'Search by title, tune, composer, or lyric.'} Down Arrow: first result. Up and Down move between results. Escape returns to search.</span>
            <button type="submit" aria-label={hasNumberLabel ? 'Go or search' : 'Search hymns'}>Go</button>
            {numberError && <p id="number-error" className="number-error" role="alert">{numberError}</p>}
          </div>
        </form>
        {!isRevised && <nav className="compact-navigation" aria-label={isPsalter ? 'Psalter navigation' : 'Hymn navigation'}>
          <button className="compact-icon-button" type="button" aria-label={isPsalter ? 'Previous Psalter number' : previousHymn ? `Previous hymn: ${previousHymn.title}` : 'Previous hymn'} disabled={isPsalter ? selectedSong.number <= songbook.range.first : !previousHymn} onClick={() => isPsalter ? chooseNumber(selectedSong.number - 1) : previousHymn && chooseSong(previousHymn)}><NavigationArrow direction="previous" /></button>
          <button className="compact-icon-button" type="button" aria-label={isPsalter ? 'Next Psalter number' : nextHymn ? `Next hymn: ${nextHymn.title}` : 'Next hymn'} disabled={isPsalter ? selectedSong.number >= songbook.range.last : !nextHymn} onClick={() => isPsalter ? chooseNumber(selectedSong.number + 1) : nextHymn && chooseSong(nextHymn)}><NavigationArrow direction="next" /></button>
        </nav>}
        {isRevised && <nav className="compact-navigation" aria-label="Revised Psalter navigation">
          <button className="compact-icon-button" type="button" aria-label="Previous revised setting" disabled={previousRevised === undefined} onClick={() => chooseRevisedSlot(previousRevised)}><NavigationArrow direction="previous" /></button>
          <button className="compact-icon-button" type="button" aria-label="Next revised setting" disabled={nextRevised === undefined} onClick={() => chooseRevisedSlot(nextRevised)}><NavigationArrow direction="next" /></button>
        </nav>}
      </header>
      <div ref={onUpdatePromptTarget} />
      <main className="viewer-layout">
        {isRevised && <>{revisedRail('top')}<small className="revised-rail-hint">Partial edition. Dotted codes open a rights notice. Subscripts mark Scripture verses; the triangle marks a continuation.</small></>}
        {!hasNumberLabel && <div className="hymn-title-picker">
          <label htmlFor="hymn-title">Choose hymn by title</label>
          <select id="hymn-title" value={selectedSong.id} onChange={event => { const hymn = listedSongs.find(song => song.id === event.target.value); if (hymn) chooseSong(hymn); }}>
            {hymnsByTitle.map(hymn => <option key={hymn.id} value={hymn.id}>{hymn.title || 'Untitled hymn'}</option>)}
          </select>
        </div>}
        {isPsalter && <NumberNavigation favorites={numberFavorites} linkedTrack={linkedNumberTrack} bookName={songbook.shortName} first={songbook.range.first} last={songbook.range.last} selected={selectedSong.number} placement="top" onSelect={chooseNumber} />}
        <section className="search-context" aria-label={`${songbook.shortName} search`} onKeyDown={event => {
          if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          searchInputRef.current?.focus();
        }} hidden={!searchSession || !!numberError || (isPsalter && searchSession.view === 'song' && /^\d+$/.test(query.trim()))}>
          {searchSession && <div className="search-context-actions">
            {searchSession.view === 'song' && <button type="button" onClick={returnToResults}>← Back to results for “{query}”</button>}
            <button type="button" onClick={() => { updateQuery(''); searchInputRef.current?.focus(); }}>Clear search</button>
          </div>}
          {searchSession?.view === 'results' ? (
            <div ref={resultsRef} className="search-results" role="region" aria-label="Search results" onKeyDown={handleResultKeys}>
              {!hasCurrentBookSearchIndex && !searchError ? <p className="result-count" role="status">Loading the complete search index…</p> : searchError ? <p className="notice error" role="alert">{searchError}</p> : <p className="result-count" role="status">{results.length === 30 ? 'First 30 matches' : `${results.length} ${results.length === 1 ? 'match' : 'matches'}`}</p>}
              {results.map((song) => (
                <button className={`result-card${hasNumberLabel ? '' : ' result-card--title'}`} type="button" aria-current={song.id === selectedSong.id ? 'true' : undefined} key={song.id} data-song-id={song.id} onClick={() => chooseSong(song, { fromResults: true })}>
                  {hasNumberLabel && <span className="result-number">{isRevised ? song.id : song.number}</span>}
                  <span>
                    <strong>{song.title || `${songbook.shortName} ${song.number}`}</strong>
                    <small>{[song.psalmNumber ? `Psalm ${song.psalmNumber}` : '', song.tune, variantLabel(song.variant), !isPsalter ? songbook.shortName : ''].filter(Boolean).join(' · ')}</small>
                  </span>
                </button>
              ))}
              {hasCurrentBookSearchIndex && !searchError && !results.length && <p className="empty-state">No songs match your search.</p>}
            </div>
          ) : null}
        </section>

        <section className="score-panel" aria-labelledby="score-title" ref={setSwipeHost}
          data-score-swipe-pending={!heldNotice && lastReadyBook.current === songbook.id ? '' : undefined}>
          <div className="song-frontmatter">
          <div className="score-heading">
            <p className="print-only">{songbook.shortName} <span className="print-selection-number">{settingCode}</span>{selectedSong.variant ? ` · ${variantLabel(selectedSong.variant)}` : ''}</p>
            <HymnalSongLine numberLabel={numberLabel} tune={heldNotice ? undefined : entry.songs.length === 1 ? tune : sharedStanzaTune(entry.songs)} scripture={heldNotice ? undefined : readPsalm} />
            {isRevised && !heldNotice && selectedSong.note && <p className="revised-coverage">Psalm coverage: {selectedSong.note}</p>}
            <div className="hymnal-title-row">
              <div className="hymnal-title-copy">
                <h2 id="score-title" aria-live="polite" ref={scoreHeadingRef} tabIndex={-1}>{scoreTitle}</h2>
                {!heldNotice && <HymnalComposer credit={composer} />}
              </div>
              {!heldNotice && <button type="button" className="song-bookmark" aria-label={`Favorite ${songbook.shortName} ${settingCode}, ${selectedSong.title}`} title={favorite ? 'Remove from favorites' : 'Add to favorites'} aria-pressed={favorite} disabled={favoriteDisabled} onClick={toggleFavorite}>
                <BookmarkIcon filled={favorite} />
              </button>}
            </div>
            {entry.songs.length > 1 && <HymnalTuneOptions choices={entry.songs} selectedId={selectedSong.id}
              settingName={variantLabel} choose={song => chooseSong(song, { focusHeading: false })} />}
            <p className="print-only">{[loadedSong?.tune ?? selectedSong.tune, loadedSong?.composer ?? selectedSong.composer].filter(Boolean).join(' · ')}{selectedSong.catalogId ? ` · Original catalog: ${selectedSong.catalogId}` : ''}</p>
            <p className="visually-hidden" role="status">Showing {numberLabel}: {scoreTitle}</p>
          </div>
          {psalmOpen && selectedSong.psalmNumber && <Suspense fallback={placeholder('Loading Psalm…')}><PsalmReader number={selectedSong.psalmNumber} /></Suspense>}

          {selection.warning && <p className="notice" role="alert">{selection.warning}</p>}
          {selection.notice && <p className="notice" role="status">{selection.notice}</p>}
          </div>
          {heldNotice ? <>
            <p className="notice" role="status">{heldNotice}</p>
            {!selection.unavailableCode && !!selectedSong.olderPsalterNumbers?.length && <nav className="older-psalter-links screen-only" aria-label="Older Psalter settings">
              <p>These are older settings. Their music or lyrics may differ.</p>
              {selectedSong.olderPsalterNumbers.map(number => <a key={number} href={'/?book=psalter-1912&number='+number+'&tune=psalter'+number}>Open older Psalter #{number}</a>)}
            </nav>}
          </> : loadedSong && ScoreViewer ? (
              <ScoreViewer key={`${songbook.id}:${loadedSong.id}:${viewerRevision}`} song={loadedSong} songbook={songbook} initialSettings={selection.preferences
                ? settingsForSongNavigation(selection.preferences.settings, selection.preferences.voices, loadedSong.voices) : selection.settings} onSettingsChange={captureSettings} desktopReader={desktopReader} readingTarget={readingTarget} actionsTarget={menuVisible || libraryVisited ? actionsTarget : null} drawerSettings={{ target: settingsTarget, playbackTarget: drawerPlaybackTarget, open: menuVisible && drawerSection === 'settings', onOpen: opener => openDrawer('settings', opener), onShuffleOpen: openShuffle,
                displayOptions: <Suspense fallback={placeholder('Loading display settings.')}><DisplaySettings experimentalRenderer={experimentalRenderer} selectPreviewRenderer={selectPreviewRenderer} printExperimental={experimentalPrintEnabled()} screenWakeStatus={screenWakeStatus} /></Suspense> }} collectionActions={{
                favorite, favoriteLabel: duplicateFavoriteLabel, addToListDisabled: !collections.ready || !currentSelection, favoriteDisabled,
                onFavorite: toggleFavorite,
                onAddToList: () => { if (collections.ready && currentSelection) { chooseLibraryPane('lists'); setAddToListFocusRequest(value => value + 1); setCollectionNotice(''); if (!desktopReader) openDrawer('library', document.querySelector<HTMLElement>('.library-toggle') ?? scoreHeadingRef.current!); } },
              }} />
          ) : loadError ? <p className="notice error" role="alert">{loadError}</p> : <ScorePending key={selectedSong.id} quiet={lastReadyBook.current === songbook.id} />}
          <p className="print-only print-build-marker">App v{__APP_VERSION__} · build {__APP_BUILD__}</p>
        </section>
        {isRevised && revisedRail('bottom')}
        {isPsalter && <NumberNavigation favorites={numberFavorites} linkedTrack={linkedNumberTrack} bookName={songbook.shortName} first={songbook.range.first} last={songbook.range.last} selected={selectedSong.number} placement="bottom" onSelect={chooseNumber} />}
      </main>

      <footer className="site-footer">
          <nav className="hymnal-guide-links" aria-label="Help and reference"><a href="/about.html">Guide</a><a href="/psalter-index.html" aria-label="1912 index: Psalter by number">1912 index</a></nav>
          <details className="hymnal-footer-details" onToggle={event => setFooterOpen(event.currentTarget.open)}>
          <summary>More &amp; updates</summary>
          <div className="hymnal-footer-links">{footerLinks}<div ref={onUpdateFooterTarget}/></div>
        </details>
      </footer>
      </div>
      {desktopReader && <aside className="desktop-reading screen-only" aria-label="Reading and score settings">
        <header className="desktop-reading-heading"><p>{numberLabel}</p>
          <nav className="viewer-drawer-tabs" aria-label="Reading and score settings">
            <button id="desktop-lyrics-tab" aria-controls="desktop-reading-scroll" aria-current={drawerSection === 'library' ? 'page' : undefined} onClick={() => setDrawerSection('library')}>Full lyrics</button>
            <button id="desktop-settings-tab" aria-controls="song-settings-pane" aria-current={drawerSection === 'settings' ? 'page' : undefined} onClick={() => { setDrawerSection('settings'); requestAnimationFrame(() => document.getElementById('song-settings-heading')?.focus({ preventScroll:true })); }}>Score settings</button>
          </nav>
        </header>
        <div id="desktop-reading-scroll" className="desktop-reading-scroll" ref={setReadingTarget} tabIndex={0} hidden={drawerSection === 'settings'} aria-label="Scrollable lyrics">
          {heldNotice ? <p>Lyrics are unavailable for this setting.</p> : !loadedSong ? <p role="status">Loading lyrics.</p> : null}
        </div>
      </aside>}
      <ViewerDrawer playbackTargetRef={setDrawerPlaybackTarget} open={modalMenuOpen} docked={desktopMenu} wideReader={desktopReader} focusRequest={drawerFocusRequest} section={drawerSection} onSection={section => {
        if (section === 'library') setLibraryVisited(true);
        if (!desktopReader) setDrawerSection(section);
      }} onClose={() => closeDrawer()} opener={drawerOpener} restorePosition={restoreDrawerPosition}>
        <section id="song-settings-pane" aria-labelledby="song-settings-heading" data-drawer-section="settings" hidden={drawerSection !== 'settings'}>
          <h2 className="visually-hidden" id="song-settings-heading" tabIndex={-1}>Song and playback settings</h2>
          <p className="drawer-song-title">{hasNumberLabel ? `${numberLabel} · ` : ''}{scoreTitle}</p>
          {!heldNotice && <TuneCredits tune={tune} composer={composer} catalog={selectedSong.catalogId} />}
          <div className="song-actions-target" ref={setActionsTarget}>{!loadedSong && <p role="status">{heldNotice ?? 'Song actions are available when the score loads.'}</p>}</div>
          {collectionNotice && <p className="notice collection-notice" role="status">{collectionNotice}{collections.storageNotice ? ` ${collections.storageNotice}` : ''}</p>}
          <div ref={setSettingsTarget}>{!loadedSong && <p role="status">Settings are available when the score loads.</p>}</div>
          {!loadedSong && menuVisible && drawerSection === 'settings' && <section className="settings-group" aria-label="Display settings"><h3 className="settings-group-title">Display</h3><Suspense fallback={placeholder('Loading display settings.')}><DisplaySettings experimentalRenderer={experimentalRenderer} selectPreviewRenderer={selectPreviewRenderer} printExperimental={experimentalPrintEnabled()} screenWakeStatus={screenWakeStatus} /></Suspense></section>}
          <details id="book-shuffle-settings" ref={shuffleDetails} className="shuffle-settings settings-disclosure" onToggle={event => { if (event.currentTarget.open) setShuffleVisited(true); }}>
            <summary>Book Shuffle playback</summary>
            {shuffleVisited && <Suspense fallback={placeholder('Loading shuffle playback.')}>
              <BookShuffle book={songbook} stopShuffle={stopShuffle} onShuffle={(song, nextSongbook) => chooseSong(song, { nextSongbook, shuffle: true })} topic={topicShuffle} clearTopic={() => setTopicShuffle(undefined)} tempo={(currentSelection?.settings ?? selection.preferences?.settings ?? selection.settings)?.tempo} />
            </Suspense>}
          </details>
        </section>
        <section data-drawer-section="library" hidden={!desktopReader && drawerSection !== 'library'}>
          <nav className="library-navigation" aria-label="Library sections">
            {([['books','Books'],['topics','Topics'],['favorites','Favorites'],['lists','Service lists']] as const).map(([pane,label])=>
              <button key={pane} type="button" aria-current={libraryPane === pane ? 'page' : undefined} aria-controls={pane === 'favorites' || pane === 'lists' ? 'library-collections' : `library-${pane}`} onClick={event=>{chooseLibraryPane(pane); const scroll = event.currentTarget.closest<HTMLElement>('.viewer-drawer-content'); if (scroll) scroll.scrollTop = 0;}}>{label}</button>)}
          </nav>
          <div id="library-books" hidden={libraryPane !== 'books'}>
          {menuVisible && (desktopReader || drawerSection === 'library') && <Suspense fallback={placeholder('Loading songbooks.')}>
            <BookShelf books={installedSongbooks} currentId={songbook.id} onSelect={chooseSongbook} error={bookError} />
          </Suspense>}
          <details className="library-help"><summary>About this book</summary>
            {isRevised ? <p>This partial book has {listedSongs.filter(song => !song.unavailableReason).length} reviewed scores. Listed rights restrictions are shown without notation or lyrics; the rest are not yet transcribed.</p> : <p>{songbook.displayName} is available locally: {isPsalter ? songbook.manifest.canonicalCount : listedSongs.length} {isPsalter ? 'numbered selections' : 'hymns'} and {songbook.manifest.arrangementCount - songbook.manifest.canonicalCount} alternate settings.</p>}
            <p>Search includes every encoded stanza, including hyphenated lyric underlay.</p>
            {!hasNumberLabel && <p>Original catalog IDs, source credits, and edition notes stay with each hymn. Rights vary by source and territory.</p>}
            {songbook.playlistUrl && <p><a href={songbook.playlistUrl} target="_blank" rel="noreferrer">{songbook.displayName} on Spotify</a></p>}
          </details>
          </div>
          <div id="library-topics" className="topic-library-pane" hidden={libraryPane !== 'topics'}>
            {topicsVisited && <Suspense fallback={placeholder('Loading curated topics.')}>
              <TopicsPanel books={installedSongbooks} visible={libraryPane === 'topics' && menuVisible && (desktopReader || drawerSection === 'library')} onOpen={(nextSongbook, song) => chooseSong(song, { nextSongbook })} onPrepareShuffle={(scope, opener) => { setTopicShuffle(scope); openShuffle(desktopMenu ? opener : document.querySelector<HTMLButtonElement>('.library-toggle') ?? opener); }} />
            </Suspense>}
          </div>
          <div id="library-collections" hidden={libraryPane !== 'favorites' && libraryPane !== 'lists'}>{collectionsVisited && <Suspense fallback={placeholder('Loading saved library.')}>
            <CollectionsPanel section={libraryPane === 'lists' ? 'lists' : 'favorites'} focusRequest={addToListFocusRequest} controller={collections} currentSelection={currentSelection} songbooks={installedSongbooks} onOpen={openSavedSong} onPrint={openBooklet} />
          </Suspense>}</div>
        </section>

      </ViewerDrawer>
    </div></PrintedHymnalContext.Provider>
  );
}
