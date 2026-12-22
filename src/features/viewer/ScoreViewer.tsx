import { playbackTempo, playbackMeasureOverride, sourceTempoPolicy } from './sourceTempoPolicy';
import { sopranoEmphasisVoiceId } from './sopranoEmphasis';
import { isSourceTimingReady } from '../../data/timingWitnesses';
import { projectHymnLyrics } from '../../domain/hymnLyricPolicy';
import { restoreSourceEditionUpdateVoices } from '../pwa/sourceEditionVoiceSelection';
import { hymnLyricTranscriptFromAbc } from '../../data/hymns/lyrics';
import { originalLyricsPreferenceKey, readOriginalLyricsPreference, saveOriginalLyricsPreference } from './originalLyricsPreference';
import { useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { RegisterVisibleScore, VisibleScoreRegistration } from './playbackTracking';
import abcjs from 'abcjs';
import { useMidiOutput } from './useMidiOutput';
import { createPortal } from 'react-dom';
import { formatLyricTranscriptLine, lyricTranscriptStanzaNumber } from '../../domain/lyricTranscript';
import { getReviewedUnderlay, qualifyAllCreaturesUnderlayParts, reconstructReviewedUnderlayTranscript } from '../../domain/reviewedUnderlay';
import { getEditorialStanzaUnderlay } from '../../domain/editorialStanzaUnderlay';
import { getPublishedStanzaVariant } from '../../domain/publishedStanzaVariant';
import { lyricTranscriptFromAbc } from '../../data/legacyPsalterCatalog';
import type { LyricTranscriptLine } from '../../domain/lyricTranscript';
import type { SongbookSong } from '../../domain/songbook';
import type { SongbookPackage } from '../../domain/songbookPackage';
import { PrintedHymnalContext } from './PrintedHymnalContext';
import { SongReading, EditionCredits } from './SongReading';
import { readIssueReportingConfig } from '../issues/issueReportingConfig';
import { issueIdentity } from '../issues/issueIdentity';
import { extractUnderlayModel, hasGroupedStanzas, ScoreRenderer } from './ScoreRenderer';
import type { ScreenScoreFit } from './ScoreRenderer';
import { psalter26UnderlayCarrier, reconstructCarrierTranscript } from './underlayCarrier';
import { psalter31UnderlayCarrier, reconstructPsalter31Transcript } from './underlayCarrier31';
import { hasPsalter99CarrierSource, reconstructPsalter99Transcript, withPsalter99StanzaIdentities } from './underlayCarrier99';
import { hasRepeatUnderlaySource, psalter211RepeatUnderlay, psalter345RepeatUnderlay } from './repeatUnderlay';
import { displayKey } from './displayKey';
import { useScorePinch } from './useScorePinch';
import { MIN_SCORE_SCALE, MAX_SCORE_SCALE, SCORE_SCALE_STEP } from './scoreScale';
import { psalter143DisplayKey } from './keySignatures143';
import { psalter226DisplayKey } from './keySignatures226';
import { TURN_YOUR_EYES_AUDIO_SOURCE } from './audioPlaybackIdentity';
import type { TrackingSchedule } from './playbackTracking';
import type { PlaybackTrackingControllerValue } from './PlaybackTrackingController';
import { instruments, isInstrument, isOptionalInstrument } from './instruments';
import type { Instrument } from './instruments';
import { useOptionalInstrument } from './useOptionalInstrument';
import { clearViewerUpdateSnapshot, readViewerAfterUpdate, saveViewerForUpdate, setUpdateBusy, isUpdateBusy, subscribeUpdateBusy, UPDATE_PREPARE_EVENT } from '../pwa/updateSession';
import { restorePrintVerseSelection } from '../pwa/printSelection';
import type { ViewerUpdateSettings } from '../pwa/updateSession';
import { normalizeViewerSettings, voiceIdsToIndexes, voiceIndexesToIds } from '../sharing/viewerSettings';
import type { ViewerSettings } from '../sharing/viewerSettings';
import type { SongActionPanel, SongCollectionActions } from './SongActions';
import { DeferredFeature } from '../DeferredFeature';
import '../sharing/ShareSettings.css';
import type { PreparedScreenAbc } from '../export/abcExport';
import './playbackTracking.css';

const loadSongActions = () => import('./SongActions').then(module => module.SongActions);
const loadScoreSettingsControls = () => import('./ScoreSettingsControls').then(module => module.ScoreSettingsControls);
const loadPlaybackTracking = () => import('./PlaybackTrackingController').then(module => module.PlaybackTrackingController);
const emptyTracking: PlaybackTrackingControllerValue = {
  written: undefined, pending: undefined, notice: '', available: false, overlapping: [], follow: false, suspended: false,
  registerVisible: () => () => {}, snapshot: () => undefined,
  loading: () => {}, start: () => {}, clearActive: () => {}, clearSelection: () => {},
  setNotice: () => {}, setAutoScroll: () => {}, dismissOverlapping: () => {}, chooseHead: () => {}, label: () => '',
};

const reportingEnabled = Boolean(readIssueReportingConfig());
const loadIssueReporter = () => import('../issues/IssueReporter').then(module => module.IssueReporter);
// The optional tracking controller can arrive after the music is visible.
// Rebind its current score(s) in place instead of engraving every note again.
function useVisibleScores(register: RegisterVisibleScore) {
  const active = useRef(register);
  const scores = useRef(new Map<VisibleScoreRegistration, () => void>());
  useLayoutEffect(() => {
    active.current = register;
    for (const [score, dispose] of scores.current) {
      dispose();
      scores.current.set(score, register(score));
    }
  }, [register]);
  return useCallback<RegisterVisibleScore>(score => {
    const current = scores.current;
    current.set(score, active.current(score));
    return () => {
      current.get(score)?.();
      current.delete(score);
    };
  }, []);
}

const loadAbcDownload = () => import('../export/AbcDownload').then(module => module.AbcDownload);
const loadShareSettings = () => import('../sharing/ShareSettingsContent').then(module => module.ShareSettingsContent);

interface ScoreViewerProps {
  song: SongbookSong;
  songbook?: SongbookPackage;
  navigation?: (placement: 'top' | 'bottom') => ReactNode;
  initialSettings?: ViewerSettings;
  onSettingsChange?: (settings: ViewerSettings) => void;
  presentationOnly?: boolean;
  onPrintReady?: (error?: string) => void;
  actionsTarget?: HTMLElement | null;
  desktopReader?: boolean;
  readingTarget?: HTMLElement | null;
  collectionActions?: SongCollectionActions;
  drawerSettings?: { target: HTMLElement | null; playbackTarget?: HTMLElement | null; open: boolean; displayOptions?: ReactNode; onOpen: (opener: HTMLButtonElement) => void; onShuffleOpen?: (opener: HTMLButtonElement) => void };
}
type PlaybackState = 'idle' | 'loading' | 'playing' | 'paused' | 'stopped' | 'finished' | 'error';
const instrumentPreferenceKey = 'psalter.instrument';
const savedInstrument = (): Instrument => {
  try {
    const value = window.localStorage.getItem(instrumentPreferenceKey);
    if (isInstrument(value)) return value;
  } catch {
    // Playback still works when storage is unavailable (for example, in a restricted browser).
  }
  return 'piano';
};
const MIN_TRANSPOSE = -10;
const MAX_TRANSPOSE = 12;

const playbackStatus = (state: PlaybackState, instrument: Instrument, download: { instrument?: Instrument; message: string; busy: boolean }) => {
  const name = instrument === 'piano' ? 'Piano' : instrument === 'organ' ? 'Organ' : instruments[instrument].label;
  if (isOptionalInstrument(instrument) && (state === 'idle' || (state !== 'playing' && download.busy))) {
    const selected = `${name} selected. Press Play to begin.`;
    return download.instrument === instrument ? download.message || selected : selected;
  }
  const downloadResult = isOptionalInstrument(instrument) && download.instrument === instrument && download.message ? ` ${download.message}` : '';
  if (state === 'loading') return `${name} is loading.`;
  if (state === 'playing') return `${name} is playing.`;
  if (state === 'paused') return `${name} paused. Resume or stop playback.`;
  if (state === 'stopped') return `${name} stopped.${downloadResult}`;
  if (state === 'finished') return `${name} playback finished.${downloadResult}`;
  if (state === 'error') return `${name} playback could not start.${downloadResult}`;
  return `${name} ready.`;
};

const playButtonLabel = (instrument: Instrument) => `Play ${instrument === 'piano' ? 'piano' : instrument === 'organ' ? 'organ' : instruments[instrument].label.toLowerCase()}`;


/** Alternate callers must meet the same readiness boundary as the async song loader. */
export const loadScoreAudio = () => import('./audioPlayback').then(module => ({ ...module, abcjs }));

export function ScoreViewer(props: ScoreViewerProps) {
  const ready = isSourceTimingReady(props.song.id, props.song.sourceTimingContext);
  useEffect(() => {
    if (!ready) props.onPrintReady?.('This score could not be loaded.');
  }, [ready, props.onPrintReady]);
  return ready ? <ReadyScoreViewer {...props} />
    : <p className="notice error" role="alert">This score could not be loaded. Try opening the score again.</p>;
}

function ReadyScoreViewer({ song, songbook, navigation, initialSettings, onSettingsChange, presentationOnly = false, onPrintReady, actionsTarget, collectionActions, drawerSettings, desktopReader, readingTarget }: ScoreViewerProps) {
  const shuffleActive = useSyncExternalStore(subscribeUpdateBusy, () => isUpdateBusy('shuffle'));
  const printed = useContext(PrintedHymnalContext);
  const repeatUnderlay = song.id === 'psalter211' && hasRepeatUnderlaySource(song.abc, psalter211RepeatUnderlay)
    ? psalter211RepeatUnderlay
    : song.id === 'psalter345' && hasRepeatUnderlaySource(song.abc, psalter345RepeatUnderlay)
      ? psalter345RepeatUnderlay : undefined;
  const carrier99 = hasPsalter99CarrierSource(song.id, song.abc);
  const sourceReviewedUnderlay = useMemo(() => getReviewedUnderlay(song.id, song.abc), [song.id, song.abc]);
  const editorialUnderlay = song.editorialUnderlay ?? getEditorialStanzaUnderlay(song.id, song.abc);
  const publishedVariant = useMemo(() => getPublishedStanzaVariant(song.id, song.abc), [song.id, song.abc]);
  const sourceUnderlayAbc = useMemo(() => sourceReviewedUnderlay?.abc ?? editorialUnderlay?.abc ?? publishedVariant?.abc ?? withPsalter99StanzaIdentities(song.id, song.abc), [song.id, song.abc, sourceReviewedUnderlay, editorialUnderlay, publishedVariant]);
  const sourceUnderlayModel = useMemo(() => extractUnderlayModel(sourceUnderlayAbc, sourceReviewedUnderlay?.identity), [sourceUnderlayAbc, sourceReviewedUnderlay]);
  const sourceLyrics = useMemo<readonly LyricTranscriptLine[]>(() => {
    if (publishedVariant) return hymnLyricTranscriptFromAbc(publishedVariant.abc);
    const carrier = reconstructCarrierTranscript(song.id, song.abc, psalter26UnderlayCarrier, extractUnderlayModel)
      ?? reconstructPsalter31Transcript(song.id, song.abc, psalter31UnderlayCarrier, extractUnderlayModel)
      ?? reconstructPsalter99Transcript(song.id, song.abc);
    // Reviewed carrier reconstructions retain w: syntax. For legacy packages
    // without provenance, retain their historical underlay-style formatting.
    if (carrier) return carrier.map((text) => ({ kind: 'underlay', text }));
    const reviewed = reconstructReviewedUnderlayTranscript(song.id, song.abc);
    if (reviewed) return lyricTranscriptFromAbc(song.abc, song.id, reviewed);
    return song.lyricTranscript ?? song.lyrics.map((text) => ({ kind: 'underlay', text }));
  }, [song.id, song.abc, song.lyricTranscript, song.lyrics, publishedVariant]);
  const sourceVoiceIds = useMemo(() => [...new Set(song.abc.split(/\r?\n/).flatMap((line) => /^V:[ \t]*([^\s]+)/.exec(line)?.[1] ?? []))], [song.abc]);
  const printableVerseNumbers = useMemo(() => [...new Set([
    ...sourceUnderlayModel.stanzaNumbers,
    ...(repeatUnderlay?.stanzaNumbers ?? []),
    ...sourceLyrics.flatMap((line) => {
      const number = lyricTranscriptStanzaNumber(line);
      return number === undefined ? [] : [number];
    }),
  ])].sort((left, right) => left - right), [sourceLyrics, sourceUnderlayModel.stanzaNumbers, repeatUnderlay]);
  const allVoiceIndexes = useMemo(() => song.voices.map((_, index) => index), [song.voices]);
  const [initialState] = useState<{ settings: Partial<ViewerUpdateSettings> & Pick<ViewerSettings, 'playbackCount'>; error?: string }>(() => {
    // An approved update snapshot captures newer choices than an older share URL.
    // Presentation-only copies must neither consume nor overwrite this tab state.
    const afterUpdate = presentationOnly ? {} : restoreSourceEditionUpdateVoices(
      song.id, song.sourceSha256, song.voices.map(voice => voice.id), readViewerAfterUpdate(song.id),
    );
    if (Object.keys(afterUpdate).length > 0) return { settings: afterUpdate };
    if (initialSettings === undefined) return { settings: {} };
    const settings = normalizeViewerSettings(initialSettings, { voiceIds: song.voices.map(voice => voice.id), printableVerseNumbers });
    if (!settings) return {
      settings: { visibleVoices: [], selectedPrintVerses: [], printVerseSelection: null },
      error: 'Saved choices no longer match this score. Choose parts and verses again, then save.',
    };
    return { settings: {
      ...settings,
      visibleVoices: settings.visibleVoiceIds === undefined ? undefined : voiceIdsToIndexes(settings.visibleVoiceIds, song.voices),
      selectedPrintVerses: settings.selectedPrintVerses === undefined ? undefined : [...settings.selectedPrintVerses],
    } };
  });
  const restoredSettings = initialState.settings;
  const [visibleVoices, setVisibleVoices] = useState<readonly number[]>(() => restoredSettings.visibleVoices?.filter((index) => allVoiceIndexes.includes(index)) ?? allVoiceIndexes);
  const defaultLyricProjection = useMemo(() => projectHymnLyrics(song.id, song.abc), [song.id, song.abc]);
  const [showOriginalLyrics, setShowOriginalLyrics] = useState(() => restoredSettings.showOriginalLyrics
    ?? (defaultLyricProjection && defaultLyricProjection.sourceSupported ? readOriginalLyricsPreference(song.id, defaultLyricProjection.policy.sourceSha256) : false));
  const [lyricsPreferenceNotice, setLyricsPreferenceNotice] = useState('');
  const lyricProjection = useMemo(() => showOriginalLyrics ? projectHymnLyrics(song.id, song.abc, true)
    : defaultLyricProjection, [song.id, song.abc, showOriginalLyrics, defaultLyricProjection]);
  const lyricFiltered = !!lyricProjection && lyricProjection.status !== 'original';
  const reviewedUnderlay = lyricFiltered ? undefined : qualifyAllCreaturesUnderlayParts(song.id, sourceReviewedUnderlay, visibleVoices);
  const underlayAbc = lyricFiltered ? lyricProjection.projectedABC
    : sourceReviewedUnderlay && !reviewedUnderlay ? publishedVariant?.abc ?? song.abc : sourceUnderlayAbc;
  const underlayIdentity = lyricFiltered ? lyricProjection.identity : reviewedUnderlay?.identity;
  const underlayModel = useMemo(() => {
    if (!lyricFiltered) return sourceReviewedUnderlay && !reviewedUnderlay ? extractUnderlayModel(underlayAbc) : sourceUnderlayModel;
    const model = extractUnderlayModel(underlayAbc, underlayIdentity);
    return lyricProjection.underlaySelectionSupported || lyricProjection.allowedStanzaNumbers.length === 0
      ? model : { ...model, ambiguous: true };
  }, [lyricFiltered, lyricProjection, underlayAbc, underlayIdentity, sourceUnderlayModel, sourceReviewedUnderlay, reviewedUnderlay]);
  const lyrics = useMemo(() => lyricFiltered ? hymnLyricTranscriptFromAbc(lyricProjection.projectedABC)
    : sourceLyrics, [lyricFiltered, lyricProjection, sourceLyrics]);
  const availablePrintVerseNumbers = lyricFiltered
    ? printableVerseNumbers.filter(number => lyricProjection.allowedStanzaNumbers.includes(number)) : printableVerseNumbers;
  const allLyricsHidden = lyricFiltered && lyricProjection.allowedStanzaNumbers.length === 0;
  const lyricDisplayNote = !lyricProjection ? undefined : showOriginalLyrics
    ? 'Lyric display: full original verses enabled.'
    : lyricProjection.status === 'unsupported-source'
      ? 'Lyric display: source revision is unverified for default verse selection; all lyrics hidden.'
      : `Lyric display: default selection; original verses ${lyricProjection.hiddenStanzaNumbers.join(', ')} hidden.${allLyricsHidden ? ' All stanza and refrain words hidden; music only.' : ` Retained original verses: ${lyricProjection.allowedStanzaNumbers.join(', ')}.`}`;
  useEffect(() => {
    if (!defaultLyricProjection?.sourceSupported || presentationOnly) return;
    const key = originalLyricsPreferenceKey(song.id, defaultLyricProjection.policy.sourceSha256);
    const changed = (event: StorageEvent) => {
      try {
        if (event.storageArea === localStorage && (event.key === key || event.key === null)) setShowOriginalLyrics(readOriginalLyricsPreference(song.id, defaultLyricProjection.policy.sourceSha256));
      } catch { /* Keep this visit's choice if storage access becomes unavailable. */ }
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [defaultLyricProjection, presentationOnly, song.id]);

  const [transpose, setTranspose] = useState(restoredSettings.transpose ?? 0);
  const [learnerAccidentals, setLearnerAccidentals] = useState(restoredSettings.learnerAccidentals ?? false);
  const [scale, setScale] = useState(restoredSettings.scale ?? 1);
  const [screenFit, setScreenFit] = useState<ScreenScoreFit>();
  const scoreSizeFitId = useId();
  const scorePinchRef = useScorePinch(scale, setScale, !presentationOnly);
  const [stanzasPerGroup, setStanzasPerGroup] = useState(restoredSettings.stanzasPerGroup ?? 5);
  const [tempoOverride, setTempo] = useState(restoredSettings.tempo);
  const tempo = playbackTempo(song, tempoOverride);
  const tempoPolicy = useMemo(() => sourceTempoPolicy(song), [song.id, song.abc, song.sourceSha256, song.sourceTimingContext]);
  const tempoUnit = tempoPolicy?.label ?? 'BPM';
  const [instrument, setInstrument] = useState<Instrument>(() => restoredSettings.instrument ?? savedInstrument());
  const sopranoVoiceId = useMemo(() => sopranoEmphasisVoiceId(song), [song.voices, song.voiceStructure, song.abc]);
  const [sopranoEmphasis, setSopranoEmphasis] = useState(restoredSettings.sopranoEmphasis ?? false);
  const sopranoEmphasisHelpId = useId();
  const stopRef = useRef<() => void>(() => {});
  const midi = useMidiOutput(useCallback(() => stopRef.current(), []), !!presentationOnly, restoredSettings.playbackCount);
  const midiOutput = midi.output;
  const optionalInstrument = useOptionalInstrument(instrument, !presentationOnly && !midiOutput);
  const [renderedTune, setRenderedTune] = useState<abcjs.TuneObject>();
  const [playback, setPlaybackState] = useState<PlaybackState>('idle');
  const playbackActiveRef = useRef(false);
  const setPlayback = useCallback((state: PlaybackState) => {
    // Update the reload guard in the same task as the playback request, before
    // React's passive effects can run or a worker activation can be delivered.
    playbackActiveRef.current = state === 'loading' || state === 'playing' || state === 'paused';
    if (!presentationOnly) setUpdateBusy('playback', playbackActiveRef.current);
    setPlaybackState(state);
  }, [presentationOnly]);
  const [audioError, setAudioError] = useState('');
  const [exportOpened, setExportOpened] = useState(false);
  const [preparedScreenAbc, setPreparedScreenAbc] = useState<PreparedScreenAbc>();
  const underlaySourceVisible = visibleVoices.length > 0 && (repeatUnderlay || carrier99 || (reviewedUnderlay && !reviewedUnderlay.identityOnly)
    ? visibleVoices.length > 0
    : underlayModel.rows.length === 0 || underlayModel.rows.some((row) => visibleVoices.includes(Math.max(0, sourceVoiceIds.indexOf(row.voiceId)))));
  const [savedPrintVerses, setSelectedPrintVerses] = useState<number[]>(() => restorePrintVerseSelection(
    song.id, song.sourceSha256, printableVerseNumbers, restoredSettings.selectedPrintVerses, restoredSettings.printVerseSelection,
  ));
  const selectedPrintVerses = lyricFiltered ? savedPrintVerses.filter(number => lyricProjection.allowedStanzaNumbers.includes(number)) : savedPrintVerses;
  const [actionPanelState, setActionPanelState] = useState<{ song: string; abc: string; panel: SongActionPanel }>();
  const actionPanel = actionPanelState?.song === song.id && actionPanelState.abc === song.abc ? actionPanelState.panel : undefined;
  const actionsToggleRef = useRef<HTMLButtonElement>(null);
  const actionPanelRef = useRef<HTMLElement>(null);
  const actionHeadingRef = useRef<HTMLHeadingElement>(null);
  const actionPanelId = useId();
  const closeActionPanel = () => {
    setActionPanelState(undefined);
    actionsToggleRef.current?.focus({ preventScroll: true });
  };
  const openActionPanel = (panel: SongActionPanel) => {
    setSettingsOpen(false);
    if (panel === 'export') setExportOpened(true);
    setActionPanelState({ song: song.id, abc: song.abc, panel });
  };
  useEffect(() => {
    if (!actionPanel) return;
    actionHeadingRef.current?.focus({ preventScroll: true });
    const bounds = actionPanelRef.current?.getBoundingClientRect();
    if (bounds && (bounds.top < 0 || bounds.bottom > window.innerHeight)) {
      actionPanelRef.current?.scrollIntoView?.({ block: 'start', behavior: 'auto' });
    }
  }, [actionPanel, actionPanelState]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsId = useId();
  const settingsToggleRef = useRef<HTMLButtonElement>(null);
  const settingsPanelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    // An active toolbar may be pinned far below its original place in the song.
    // Bring its opened settings into view rather than opening them offscreen.
    if (settingsOpen && (settingsPanelRef.current?.getBoundingClientRect().top ?? 0) < 0) {
      settingsPanelRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
    }
  }, [settingsOpen]);
  // The renderer keeps ambiguous hymn underlay together for every positive preference.
  const unsplitHymnLyrics = song.id.startsWith('hymn-') && underlayModel.ambiguous;
  const underlaidStanzaCount = repeatUnderlay?.stanzaNumbers.length ?? (underlayModel.ambiguous ? 0 : underlayModel.stanzaNumbers.length);
  const maxStanzasPerGroup = allLyricsHidden ? 0 : Math.max(1, underlaidStanzaCount);
  const displayedStanzasPerGroup = Math.min(stanzasPerGroup, maxStanzasPerGroup);
  // A fit belongs only to this exact screen request. Keep the reader's size
  // preference intact, and hide late reports from a previous song or setting.
  const currentScreenFit = screenFit
    && screenFit.abc === song.abc
    && screenFit.songId === song.id
    && screenFit.requestedScale === scale
    && screenFit.transpose === transpose
    && screenFit.learnerAccidentals === learnerAccidentals
    && screenFit.visibleKey === visibleVoices.join(',')
    && screenFit.stanzasPerGroup === displayedStanzasPerGroup
    && screenFit.effectiveScale > 0 && screenFit.effectiveScale < scale
    ? screenFit : undefined;
  const requestedSize = `${Math.round(scale * 100)}%`;
  const effectiveSize = currentScreenFit ? `${Math.round(currentScreenFit.effectiveScale * 1000) / 10}%` : undefined;
  const musicOnly = displayedStanzasPerGroup === 0;
  const groupedStanzas = !musicOnly && !(lyricFiltered && !lyricProjection.underlaySelectionSupported) && (repeatUnderlay
    ? repeatUnderlay.stanzaNumbers.length > displayedStanzasPerGroup
    : hasGroupedStanzas(underlayAbc, displayedStanzasPerGroup, underlayIdentity));
  const completeUnderlaidNumbers = useMemo(() => {
    if (repeatUnderlay) return new Set(repeatUnderlay.stanzaNumbers);
    // Reviewed source-carrier rows include complete paired stanzas and shared
    // choruses. Keep the full transcript available for lower-only transfers.
    if (reviewedUnderlay && !reviewedUnderlay.identityOnly) return new Set(visibleVoices.some(index => sourceVoiceIds[index] === 'T1')
      ? reviewedUnderlay.stanzaNumbers : []);
    // Tenor's printed rests omit the middle phrase. Its full poem must remain
    // available, including when the score is grouped or selected for printing.
    if (carrier99) return new Set(visibleVoices.some(index => ['T1', 'T2', 'B2'].includes(sourceVoiceIds[index]))
      ? underlayModel.stanzaNumbers : []);
    if (underlayModel.ambiguous || underlayModel.stanzaNumbers.length === 0) return new Set<number>();
    // This exact, part-qualified witness includes all five complete stanzas
    // and their shared ending. Its final singleton row belongs to every
    // stanza, so ordinal lyric slots cannot establish completeness here.
    if (song.id === 'hymn-oh_all-creatures-of-our-god-and-king-lasst-uns-erfreuen' && reviewedUnderlay
      && underlayModel.rows.length === reviewedUnderlay.identity.rows.length) return new Set(reviewedUnderlay.stanzaNumbers);
    try {
      const tune = abcjs.parseOnly(underlayAbc)[0];
      const scoreLines = tune.lines.filter((line) => line.staff?.length);
      if (scoreLines.length === 0) return new Set<number>();
      return new Set(underlayModel.stanzaNumbers.filter((_, stanzaIndex) => scoreLines.every((line) =>
        line.staff?.some((staff) => staff.voices?.some((voice) => {
          const sungNotes = voice.filter((event) => event.el_type === 'note' && !('rest' in event && event.rest));
          return sungNotes.length > 0 && sungNotes.every((event) =>
            'lyric' in event && Array.isArray(event.lyric) && event.lyric.length > stanzaIndex,
          );
        })),
      )));
    } catch { return new Set<number>(); }
  }, [song.id, underlayAbc, underlayModel, repeatUnderlay, reviewedUnderlay, carrier99, visibleVoices, sourceVoiceIds]);
  const transcriptLyrics = useMemo(() => {
    if (!groupedStanzas || repeatUnderlay || (reviewedUnderlay && !reviewedUnderlay.identityOnly) || !underlaySourceVisible) return lyrics;
    return lyrics.filter((line) => {
      const number = lyricTranscriptStanzaNumber(line);
      return !number || !completeUnderlaidNumbers.has(Number(number));
    });
  }, [completeUnderlaidNumbers, groupedStanzas, repeatUnderlay, reviewedUnderlay, lyrics, underlaySourceVisible]);
  // The verified #433 soprano carries the whole prayer. Its bass underlay is partial.
  const allLyricsUnderlaid = !musicOnly && underlaySourceVisible && (
    (visibleVoices.includes(0) &&
      song.sourceSha256?.startsWith('08234a9de445fd035a5b')) ||
    (lyrics.length > 0 && lyrics.every(line => completeUnderlaidNumbers.has(Number(lyricTranscriptStanzaNumber(line)))))
  );
  // Only collapse words proven complete in the visible score. Unnumbered
  // text and partial voice underlay remain available at the singing position.
  const visibleReading = allLyricsUnderlaid ? [] : musicOnly || !underlaySourceVisible ? lyrics
    : lyrics.filter(line => !completeUnderlaidNumbers.has(Number(lyricTranscriptStanzaNumber(line))));
  const printTranscriptLyrics = useMemo(() => {
    // An explicitly empty numbered selection has no shared chorus or echo,
    // including browser printing that does not use the disabled picker button.
    if ((reviewedUnderlay || printableVerseNumbers.length > 0) && selectedPrintVerses.length === 0) return [];
    return lyrics.filter((line) => {
      const number = lyricTranscriptStanzaNumber(line);
      return !number || (selectedPrintVerses.includes(Number(number)) && (musicOnly || !completeUnderlaidNumbers.has(Number(number)) || !underlaySourceVisible));
    });
  }, [completeUnderlaidNumbers, musicOnly, underlaySourceVisible, selectedPrintVerses, printableVerseNumbers, lyrics, reviewedUnderlay]);
  const currentSettings = useMemo<ViewerSettings>(() => ({
    transpose, learnerAccidentals, scale, stanzasPerGroup, tempo: tempoOverride, instrument,
    ...(sopranoVoiceId ? { sopranoEmphasis } : {}),
    visibleVoiceIds: voiceIndexesToIds(visibleVoices, song.voices),
    selectedPrintVerses: savedPrintVerses,
    ...(lyricProjection ? { showOriginalLyrics } : {}),
    printVerseSelection: { version: 1, available: printableVerseNumbers },
  }), [transpose, learnerAccidentals, scale, stanzasPerGroup, tempoOverride, instrument, visibleVoices, song.voices, savedPrintVerses, printableVerseNumbers, !!lyricProjection, showOriginalLyrics, sopranoVoiceId, sopranoEmphasis]);
  const settingsCallbackRef = useRef(onSettingsChange);
  settingsCallbackRef.current = onSettingsChange;
  useEffect(() => { if (!presentationOnly) settingsCallbackRef.current?.(currentSettings); }, [currentSettings, presentationOnly]);
  const printReadyRef = useRef(onPrintReady);
  printReadyRef.current = onPrintReady;
  const bookletError = !presentationOnly ? undefined : initialState.error
    ?? (visibleVoices.length > 0 && underlayModel.ambiguous && !repeatUnderlay && !musicOnly
      && !(lyricFiltered && selectedPrintVerses.length === 0)
      && availablePrintVerseNumbers.some(number => !selectedPrintVerses.includes(number))
      ? 'This score’s note-aligned verses cannot be separated reliably. Choose all verses, or choose music only and the selected transcript verses, then save it again.' : undefined)
    ?? (visibleVoices.length === 0 && !printTranscriptLyrics.some(line => formatLyricTranscriptLine(line).trim())
      ? 'This selection has no parts or printable words. Choose at least one part or a verse, then save it again.' : undefined);
  useEffect(() => { if (bookletError) printReadyRef.current?.(bookletError); }, [bookletError]);
  const reportPrintReady = useCallback((error?: string) => { printReadyRef.current?.(bookletError ?? error); }, [bookletError]);
  const printPreparedScore = () => {
    if (!scorePinchRef.current?.querySelector('[data-print-pending]')) window.print();
  };
  const rightsNotices = song.rightsNotices ?? [];
  const printNotes = useMemo(() => song.abc.split(/\r?\n/)
    .flatMap((line) => {
      const match = line.match(/^\s*N:\s*(.*?)\s*$/);
      return match?.[1] && !rightsNotices.includes(match[1]) ? [match[1]] : [];
    }), [song.abc, rightsNotices]);
  const [trackingDeferred, setTrackingDeferred] = useState(false);
  const [tracking, setTracking] = useState<PlaybackTrackingControllerValue>(emptyTracking);
  const followToggleRef = useRef<HTMLButtonElement>(null);
  const registerVisible = useVisibleScores(tracking.registerVisible);
  const trackingRef = useRef(tracking);
  trackingRef.current = tracking;
  const synthRef = useRef<{ stop(): void } | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const playRequestRef = useRef(0);

  useLayoutEffect(() => { if (!presentationOnly) clearViewerUpdateSnapshot(); }, [presentationOnly]);

  useEffect(() => { if (!presentationOnly) return () => setUpdateBusy('playback', false); }, [presentationOnly]);

  useLayoutEffect(() => {
    if (presentationOnly) return;
    const saveSettings = (event: Event) => {
      try {
        saveViewerForUpdate(song.id, { transpose, learnerAccidentals, scale, stanzasPerGroup, tempo: tempoOverride, instrument, visibleVoices, selectedPrintVerses: savedPrintVerses,
          ...(sopranoVoiceId ? { sopranoEmphasis } : {}),
          voiceSelection: song.sourceSha256 ? { version: 1, sourceSha256: song.sourceSha256, available: song.voices.map(voice => voice.id) } : null,
          ...(lyricProjection ? { showOriginalLyrics } : {}),
          printVerseSelection: { version: 1, available: printableVerseNumbers } });
      } catch { event.preventDefault(); }
    };
    window.addEventListener(UPDATE_PREPARE_EVENT, saveSettings);
    return () => window.removeEventListener(UPDATE_PREPARE_EVENT, saveSettings);
  }, [presentationOnly, song.id, song.sourceSha256, song.voices, transpose, learnerAccidentals, scale, stanzasPerGroup, tempoOverride, instrument, visibleVoices, savedPrintVerses, printableVerseNumbers, !!lyricProjection, showOriginalLyrics, sopranoVoiceId, sopranoEmphasis]);

  useEffect(() => {
    if (presentationOnly) return;
    try { window.localStorage.setItem(instrumentPreferenceKey, instrument); } catch { /* Storage is optional. */ }
  }, [instrument, presentationOnly]);

  const cancelRepeat = useRef<(() => void) | undefined>(undefined);
  const pauseTransport = useRef<{ pause(): Promise<void>; resume(): Promise<void> } | undefined>(undefined);
  const [pauseBusy, setPauseBusy] = useState(false);
  const pauseBusyRef = useRef(false);
  const stop = useCallback(() => {
    cancelRepeat.current?.();
    cancelRepeat.current = undefined;
    pauseTransport.current = undefined;
    pauseBusyRef.current = false;
    setPauseBusy(false);
    trackingRef.current.clearActive();
    playRequestRef.current += 1;
    optionalInstrument.cancel();
    const hadActiveSynth = synthRef.current !== null;
    synthRef.current?.stop();
    synthRef.current = null;
    if (hadActiveSynth || playbackActiveRef.current) setPlayback('stopped');
  }, [optionalInstrument.cancel]);
  stopRef.current = stop;

  useEffect(() => () => {
    cancelRepeat.current?.();
    playRequestRef.current += 1;
    synthRef.current?.stop();
    void audioContextRef.current?.close();
  }, []);

  const beginPlayback = useCallback(async () => {
    // Freeze the next-start choice before the first await. Taps during loading
    // and playback only update the later Play request.
    const startSelection = trackingRef.current.snapshot();
    const written = trackingRef.current.written;
    if (!renderedTune || (!midiOutput && !abcjs.synth.supportsAudio())) {
      setAudioError('This browser cannot play audio.');
      setPlayback('error');
      return;
    }
    const requestId = playRequestRef.current + 1;
    playRequestRef.current = requestId;
    try {
      setAudioError('');
      setPlayback('loading');
      setTrackingDeferred(false);
      trackingRef.current.loading();
      let context: Pick<AudioContext, 'currentTime'>;
      let synth: abcjs.MidiBuffer | ReturnType<typeof import('./midiPlayback').prepareMidiPlayback>;
      let schedule: TrackingSchedule | undefined;
      const onEnded = () => {
        if (playRequestRef.current !== requestId) return;
        synthRef.current = null;
        cancelRepeat.current = undefined;
        pauseTransport.current = undefined;
        pauseBusyRef.current = false;
        setPauseBusy(false);
        trackingRef.current.clearActive();
        setPlayback('finished');
      };
      // Unlock only the selected output from the user's Play gesture.
      const audioContext = midiOutput ? null : (audioContextRef.current ??= new window.AudioContext());
      if (audioContext) await audioContext.resume();
      else await midiOutput!.open();
      if (playRequestRef.current !== requestId) return;
      const { prepareAudioPlayback, initBuiltInBuffer, repeatBuiltInPlayback } = await loadScoreAudio();
      if (playRequestRef.current !== requestId) return;
      const audio = prepareAudioPlayback(song.abc, song.voices.map((voice) => voice.id), visibleVoices, song.id, transpose, song.sourceSha256, sopranoEmphasis ? sopranoVoiceId : undefined);
      let piano = instrument;
      let config = instruments[piano];
      // ABCJS integer-parses qpm; preserve fractional beats (105 => 52.5)
      // in both transports, with identical source, part, and timing rules.
      const measure = playbackMeasureOverride(audio.tune, tempo, tempoPolicy, tempoOverride !== undefined);
      const options = { program: config.program, midiTranspose: transpose, qpm: tempo,
        chordsOff: song.id.startsWith('hymn-'), voicesOff: audio.voicesOff };
      if (midiOutput) {
        const { prepareMidiPlayback } = await import('./midiPlayback');
        if (playRequestRef.current !== requestId) return;
        synth = prepareMidiPlayback(midiOutput, audio, options, measure, onEnded, () => {
          if (playRequestRef.current !== requestId) return;
          stop();
          setAudioError('Reconnect MIDI in Score settings.');
          setPlayback('error');
        }, { count: midi.count, onRepeat: () => {
          if (schedule && playRequestRef.current === requestId) {
            const tracking = trackingRef.current;
            tracking.clearActive();
            tracking.start(schedule, context, synth);
          }
        } });
        context = synth;
        synthRef.current = synth;
      } else {
        context = audioContext!;
        const optionalBank = await optionalInstrument.prepare().catch(error => {
          if ((instrument !== 'warmGrand' && instrument !== 'concertGrand') || playRequestRef.current !== requestId || error?.name === 'AbortError') throw error;
          config = instruments.piano;
          piano = 'piano';
          setAudioError(instruments[instrument].label + ' unavailable. Using Compact piano for this play.');
        });
        if (playRequestRef.current !== requestId) return;
        synth = new abcjs.synth.CreateSynth();
        synthRef.current = synth;
        const repeat = repeatBuiltInPlayback(midi.count, () => playRequestRef.current === requestId, onEnded, () => {
          trackingRef.current.clearActive();
        }, () => {
          // start() uses the first-pass seek only once; reuse the primed buffer.
          try {
            synth.start();
            if (schedule) trackingRef.current.start(schedule, context, synth);
          } catch (error) {
            stop();
            setAudioError(error instanceof Error ? error.message : 'Could not repeat this score.');
            setPlayback('error');
          }
        });
        cancelRepeat.current = repeat.cancel;
        // The score's own context is the same clock that drives note following.
        // Suspending it avoids seeking, rebuilding samples or restarting a verse.
        pauseTransport.current = {
          pause: async () => { repeat.hold(); await audioContext!.suspend(); },
          resume: async () => { await audioContext!.resume(); repeat.resume(); },
        };
        await initBuiltInBuffer(synth, audioContext!, audio.tune, measure, config, optionalBank?.samples,
          { ...options, onEnded: repeat.ended, sequenceCallback: audio.withPedal(piano, measure, tempo) });
        if (playRequestRef.current !== requestId) return synth.stop();
        await synth.prime();
        if (playRequestRef.current !== requestId) return synth.stop();
      }
      try {
        const adapter = await import('./playbackSchedule');
        if (playRequestRef.current !== requestId) return synth.stop();
        schedule = adapter.prepareTrackedStart({ synth, capture: audio.trackingSequence(), written,
          source: song.abc, song: song.id, transpose, qpm:tempo, selection: startSelection, controller: trackingRef.current });
      } catch (error) {
        if (startSelection) throw error;
        trackingRef.current.setNotice('Note following unavailable. Starting at the top.');
      }
      if (playRequestRef.current !== requestId) return synth.stop();
      synth.start();
      if (schedule && trackingRef.current !== emptyTracking) trackingRef.current.start(schedule, context, synth, startSelection);
      else if (trackingRef.current === emptyTracking) setTrackingDeferred(true);
      setPlayback('playing');
    } catch (error) {
      if (playRequestRef.current !== requestId) return;
      synthRef.current?.stop();
      synthRef.current = null;
      pauseTransport.current = undefined;
      trackingRef.current.clearActive();
      setAudioError(error instanceof Error ? error.message : 'Could not play this score.');
      setPlayback('error');
    }
  }, [midiOutput, midi.count, stop, instrument, optionalInstrument.prepare, renderedTune, song.abc, song.id, song.sourceSha256, song.voices, tempo, tempoOverride, tempoPolicy, transpose, visibleVoices, sopranoVoiceId, sopranoEmphasis]);

  const play = () => {
    if (audioActive) return stop();
    void beginPlayback();
  };

  const togglePause = async () => {
    const transport = pauseTransport.current;
    if (!transport || pauseBusyRef.current || (playback !== 'playing' && playback !== 'paused')) return;
    const requestId = playRequestRef.current;
    const resuming = playback === 'paused';
    pauseBusyRef.current = true;
    setPauseBusy(true);
    try {
      await (resuming ? transport.resume() : transport.pause());
      if (playRequestRef.current === requestId && pauseTransport.current === transport)
        setPlayback(resuming ? 'playing' : 'paused');
    } catch (error) {
      if (playRequestRef.current !== requestId) return;
      stop();
      setAudioError(error instanceof Error ? error.message : 'Could not pause or resume playback.');
      setPlayback('error');
    } finally {
      if (playRequestRef.current === requestId) {
        pauseBusyRef.current = false;
        setPauseBusy(false);
      }
    }
  };
  const toggleVoice = (index: number) => {
    stop();
    setVisibleVoices((current) => current.includes(index) ? current.filter((voice) => voice !== index) : [...current, index].sort((a, b) => a - b));
  };

  // Portals preserve this viewer's state and audio owner across drawer changes.
  const drawerStopFocused = useRef(false);
  const audioActive = playback === 'loading' || playback === 'playing' || playback === 'paused';
  const focusDrawerHeader = () => {
    const panel = drawerSettings?.playbackTarget?.closest('.viewer-drawer');
    const target = panel?.querySelector<HTMLElement>('[aria-label="Close menu"]') ??
      panel?.querySelector<HTMLElement>('[data-drawer-heading]');
    target?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    // Completion may remove the focused temporary control without a blur event.
    if (!audioActive && drawerStopFocused.current) { drawerStopFocused.current = false; focusDrawerHeader(); }
  }, [audioActive, drawerSettings?.playbackTarget]);
  const inDrawer = (content: ReactNode, target?: HTMLElement | null) => !drawerSettings ? content : target ? createPortal(content, target) : null;

  const reportIdentity = reportingEnabled && !presentationOnly ? issueIdentity(song, songbook) : undefined;

  return (
    <div className={`score-viewer${presentationOnly ? ' score-presentation' : ''}`}>
      {initialState.error && !presentationOnly && <p className="notice error" role="alert">{initialState.error}</p>}
      {!presentationOnly && inDrawer(<DeferredFeature key={`${songbook?.id ?? ''}:${song.id}`} label="song actions" load={loadSongActions} featureProps={{
        inline: !!drawerSettings, triggerRef: actionsToggleRef, collectionActions,
        printDisabled: !!initialState.error || (!renderedTune && visibleVoices.length > 0),
        shareDisabled: !songbook, onOpenPanel: openActionPanel,
      }} />, actionsTarget)}
      {!presentationOnly && drawerSettings?.playbackTarget && audioActive && createPortal(<button type="button" className="drawer-stop" aria-label="Stop playback" onFocus={() => { drawerStopFocused.current = true; }} onBlur={() => { drawerStopFocused.current = false; }} onClick={() => { focusDrawerHeader(); stop(); }}>Stop</button>, drawerSettings.playbackTarget)}
      {!presentationOnly && <section className={`viewer-controls viewer-controls--with-follow${audioActive ? ' viewer-controls--active' : ''}`} aria-label="Score and playback controls">
        <div className="playback-control">
          <button
            className="play-button"
            type="button"
            aria-label={playback === 'loading' ? 'Stop loading' : playback === 'playing' || playback === 'paused' ? 'Stop' : midiOutput ? 'Play on MIDI keyboard' : playButtonLabel(instrument)}
            aria-pressed={audioActive}
            disabled={midi.pending || !renderedTune || visibleVoices.length === 0}
            onClick={play}
          >
            {audioActive ? 'Stop' : midiOutput ? 'MIDI ▶' : 'Play'}
          </button>
          {!midiOutput && pauseTransport.current && (playback === 'playing' || playback === 'paused') && <button type="button"
            className="pause-playback-button text-button" disabled={pauseBusy} aria-label={playback === 'paused' ? 'Resume playback' : 'Pause playback'}
            onClick={() => void togglePause()}>{playback === 'paused' ? 'Resume' : 'Pause'}</button>}
          <p className="visually-hidden" role="status" aria-live="polite">{midiOutput ? 'MIDI: ' + playback : playbackStatus(playback, instrument, optionalInstrument)}</p>
          <span className="playback-caption" aria-hidden="true">{playback === 'loading' ? 'Loading audio…' : playback === 'playing' ? `Playing · ${tempo} ${tempoUnit}` : playback === 'paused' ? 'Paused' : midiOutput ? 'MIDI' : instruments[instrument].label}</span>
        </div>
        <div className={`control-group range-control score-size-control${currentScreenFit ? ' score-size-control--limited' : ''}`}>
          <label htmlFor="score-size">Score size <span aria-hidden="true">{requestedSize}{currentScreenFit ? ' requested' : ''}</span></label>
          {currentScreenFit && <small id={scoreSizeFitId} className="score-size-fit">Showing {effectiveSize} · maximum size for this width</small>}
          <input id="score-size" type="range" min={MIN_SCORE_SCALE} max={MAX_SCORE_SCALE} step={SCORE_SCALE_STEP} value={scale} aria-valuetext={currentScreenFit ? `${requestedSize} requested; showing ${effectiveSize}, maximum size for this width` : requestedSize} aria-describedby={currentScreenFit ? scoreSizeFitId : undefined} onChange={(event) => setScale(Number(event.target.value))} />
        </div>
        <div className="playback-follow-control">
          <button type="button" ref={followToggleRef} className="follow-toggle" aria-label="Auto-scroll to follow playing notes" aria-pressed={tracking.follow} disabled={tracking === emptyTracking || !tracking.available} aria-describedby={tracking !== emptyTracking && !tracking.available ? 'follow-unavailable' : undefined} title="Automatic scrolling is remembered between songs. Manual scrolling pauses following without stopping audio." onClick={() => tracking.setAutoScroll(!tracking.follow)}>
            <svg className="follow-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M5 5h10M5 10h10M5 15h7M18 5v14m-4-4 4 4 4-4"/></svg><span className="follow-label" aria-hidden="true">{tracking.follow ? '✓ ' : ''}Auto-scroll</span>
          </button>
          {tracking !== emptyTracking && !tracking.available && <span id="follow-unavailable" className="playback-follow-unavailable" role="status">Following unavailable for this score</span>}
          {tracking.available && tracking.follow && tracking.suspended && (playback === 'loading' || playback === 'playing') && <div className="playback-follow-paused">
            <span role="status">Follow paused</span>
            <button type="button" className="text-button" aria-label="Resume following" onClick={() => {
              // Keep keyboard focus on a stable control when Resume disappears.
              // Focus can suspend following, so restore it after moving focus.
              followToggleRef.current?.focus({ preventScroll: true });
              tracking.setAutoScroll(true);
            }}>Resume</button>
          </div>}
        </div>
        {drawerSettings?.onShuffleOpen && <button className="disclosure-button shuffle-toggle" type="button"
          aria-label={shuffleActive ? 'Open Book Shuffle settings (active)' : 'Open Book Shuffle settings'} title={shuffleActive ? 'Book Shuffle active' : 'Book Shuffle'} data-active={shuffleActive || undefined}
          aria-controls="book-shuffle-settings" onClick={event => drawerSettings.onShuffleOpen?.(event.currentTarget)}>
          <svg className="disclosure-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M3 6h2c6 0 6 12 12 12h4M17 14l4 4-4 4M3 18h2c2.3 0 3.7-1.8 5-4M14 8c1-1.3 2.1-2 4-2h3M17 2l4 4-4 4"/></svg>
        </button>}
        <button ref={settingsToggleRef} className="disclosure-button settings-toggle" type="button" aria-label="Score settings" title="Score settings" aria-expanded={drawerSettings?.open ?? settingsOpen} aria-controls={settingsId} onClick={event => drawerSettings ? drawerSettings.onOpen(event.currentTarget) : setSettingsOpen(open => !open)}>
          <svg className="disclosure-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M10 3h4l.6 2.4 1.5.9 2.4-.7 2 3.4-1.8 1.7v2.6l1.8 1.7-2 3.4-2.4-.7-1.5.9L14 21h-4l-.6-2.4-1.5-.9-2.4.7-2-3.4 1.8-1.7v-2.6L3.5 9l2-3.4 2.4.7 1.5-.9Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
      </section>}
      {!presentationOnly && actionPanel && inDrawer(<section ref={actionPanelRef} className="song-action-panel" aria-labelledby={actionPanelId} onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeActionPanel(); }
      }}>
        <div className="song-action-panel-header">
          <h2 ref={actionHeadingRef} tabIndex={-1} id={actionPanelId}>{actionPanel === 'print' ? 'Print song' : actionPanel === 'share' ? 'Share this setting' : 'Download current ABC'}</h2>
          <button type="button" className="text-button" aria-label={`Close ${actionPanel === 'print' ? 'print options' : actionPanel === 'share' ? 'share options' : 'ABC export'}`} onClick={closeActionPanel}>Close</button>
        </div>
        {actionPanel === 'print' && <>
          <p>Print or save a PDF with the current key and parts.</p>
          {availablePrintVerseNumbers.length > 0 ? <section className="print-verse-picker" aria-label="Choose verses to print">
            <p>Choose verses to print</p>
            <p className="print-verse-help">Refrains and other unnumbered text are included with the selected verses.</p>
            <div className="print-verse-options">
              {availablePrintVerseNumbers.map((number) => <label key={number}>
                <input type="checkbox" checked={selectedPrintVerses.includes(number)} onChange={() => setSelectedPrintVerses((current) => current.includes(number) ? current.filter((verse) => verse !== number) : [...current, number].sort((left, right) => left - right))} />
                Verse {number}
              </label>)}
            </div>
            <div className="print-verse-actions">
              <button type="button" className="text-button" onClick={() => setSelectedPrintVerses(availablePrintVerseNumbers)}>Select all</button>
              <button type="button" className="text-button" onClick={() => setSelectedPrintVerses([])}>Clear</button>
              <button type="button" className="print-button" disabled={selectedPrintVerses.length === 0} onClick={printPreparedScore}>Print selected verses</button>
            </div>
            {underlayModel.ambiguous && !musicOnly && <p className="notice">This setting’s note-aligned lyrics cannot yet be separated reliably; all currently enabled score lyrics will print, with only the selected transcript verses below.</p>}
          </section> : <button className="print-button" type="button" onClick={printPreparedScore}>Print song</button>}
        </>}
        {actionPanel === 'share' && songbook && <div className="share-settings"><DeferredFeature load={loadShareSettings} featureProps={{ location: { bookId: songbook.id, number: song.number, songId: song.id }, settings: currentSettings, playbackCount: midi.count }} label="Share link" /></div>}
        {actionPanel === 'export' && <div className="share-settings abc-export"><DeferredFeature load={loadAbcDownload} featureProps={{ song, songbook, prepared: preparedScreenAbc, settings: { transpose, learnerAccidentals, stanzasPerGroup: displayedStanzasPerGroup, visibleVoiceIndexes: visibleVoices, tempo, instrument, chordsOff: song.id.startsWith('hymn-'), ...(lyricProjection ? { showOriginalLyrics } : {}) } }} label="ABC export" /></div>}
      </section>, actionsTarget)}
      {!presentationOnly && inDrawer(<section ref={settingsPanelRef} className="score-settings" id={settingsId} hidden={!drawerSettings && !settingsOpen} aria-label="Score settings" onKeyDown={(event) => {
        if (event.key === 'Escape' && !drawerSettings) {
          event.preventDefault();
          event.stopPropagation();
          setSettingsOpen(false);
          settingsToggleRef.current?.focus();
        }
      }}>
        {(drawerSettings?.open ?? settingsOpen) && <DeferredFeature load={loadScoreSettingsControls} label="score settings" featureProps={{
          settingsId, displayOptions: drawerSettings?.displayOptions, displayedKey: psalter143DisplayKey(song.id, song.abc, transpose) ?? psalter226DisplayKey(song.id, song.abc, transpose) ?? displayKey(song.abc, transpose) ?? 'Unknown',
          transpose, transposeMin: MIN_TRANSPOSE, transposeMax: MAX_TRANSPOSE, setTranspose, learnerAccidentals, setLearnerAccidentals,
          hasLyrics: underlayModel.rows.length > 0 || lyrics.length > 0, unsplitHymnLyrics,
          needsAllPartsForVerseGroups: !!sourceReviewedUnderlay?.textOnlyStanzaNumbers && !reviewedUnderlay && !lyricFiltered,
          displayedStanzasPerGroup, maxStanzasPerGroup, setStanzasPerGroup,
          tempo, autoTempo: tempoOverride === undefined, tempoUnit, tempoAriaUnit: tempoPolicy?.accessibleUnit ?? 'beats per minute', setTempo,
          sopranoVoiceId, sopranoEmphasis, sopranoEmphasisHelpId, setSopranoEmphasis,
          instrument, optionalInstrument, midi,
          changeInstrument: (value: Instrument) => { stop(); setInstrument(value); setPlayback('idle'); },
          voices: song.voices, voiceStructure: song.voiceStructure, visibleVoices, allVoiceIndexes,
          setVisibleVoices, toggleVoice, stop,
        }} />}
      </section>, drawerSettings?.target)}

      {!presentationOnly && <div className="playback-tracking-tools"><DeferredFeature load={loadPlaybackTracking} featureProps={{ song: song.id, abc: song.abc, voices: song.voices, allParts: visibleVoices.length === song.voices.length, deferred: trackingDeferred, busy: audioActive, onChange: setTracking }} label="note following" /></div>}
      {!presentationOnly && audioError && <p className="notice error audio-error" role="alert">{audioError}</p>}
      {!presentationOnly && song.id === 'hymn-hc-turn-your-eyes' && song.sourceSha256 === TURN_YOUR_EYES_AUDIO_SOURCE && <p className="notice playback-edition-note">Playback follows fixed dynamic markings for this edition; the printed crescendos and diminuendos remain on the score.</p>}
      {lyricProjection && <aside className="notice hymn-lyric-defaults" aria-label="Lyric selection">
        <p>{showOriginalLyrics ? lyricProjection.sourceSupported ? 'Full original lyrics are shown.'
          : 'Full original lyrics are shown. This source revision has not been matched to the default verse selection.' : lyricProjection.status === 'unsupported-source'
          ? 'This source revision has not been matched to the default verse selection. Lyrics are hidden; the music remains available.'
          : allLyricsHidden ? 'All three verses and the refrain are hidden by default. Music only is shown.'
            : `Verses ${lyricProjection.hiddenStanzaNumbers.join(', ')} are hidden by default. Original verse numbers are retained.`}</p>
        {!presentationOnly && <label className="screen-only"><input type="checkbox" checked={showOriginalLyrics} onChange={event => {
          const enabled = event.target.checked; setShowOriginalLyrics(enabled);
          setLyricsPreferenceNotice(!lyricProjection.sourceSupported
            ? 'This source revision is unverified. Your choice will not change the default for this hymn.'
            : saveOriginalLyricsPreference(song.id, lyricProjection.policy.sourceSha256, enabled)
              ? '' : 'This choice applies for this visit. Your browser could not save the preference.');
        }} /> Show full original lyrics</label>}
        {!presentationOnly && lyricsPreferenceNotice && <p role="status">{lyricsPreferenceNotice}</p>}
      </aside>}
      {bookletError && <p className="notice error" role="alert">{bookletError}</p>}
      {!bookletError && <div ref={scorePinchRef}><ScoreRenderer
        abc={song.abc}
        songId={song.id}
        sourceTimingContext={song.sourceTimingContext}
        accessibleLabel={`Music notation for ${song.title || `Psalter ${song.number}`}`}
        scale={scale}
        transpose={transpose}
        learnerAccidentals={learnerAccidentals}
        stanzasPerGroup={displayedStanzasPerGroup}
        preparePrint={presentationOnly || actionPanel === 'print'}
        printStanzaNumbers={lyricProjection && selectedPrintVerses.length === 0 ? [] : underlayModel.ambiguous && !repeatUnderlay ? undefined : selectedPrintVerses}
        showOriginalLyrics={lyricProjection ? showOriginalLyrics : undefined}
        repeatUnderlay={repeatUnderlay}
        editorialUnderlay={editorialUnderlay}
        visibleVoiceIndexes={visibleVoices}
        onRendered={setRenderedTune}
        onScreenFit={presentationOnly ? undefined : setScreenFit}
        onScreenAbc={exportOpened ? setPreparedScreenAbc : undefined}
        registerVisible={presentationOnly ? undefined : registerVisible}
        onPrintReady={onPrintReady ? reportPrintReady : undefined}
      /></div>}
      {!presentationOnly && navigation?.('bottom')}
      {!presentationOnly && (desktopReader
        ? readingTarget && createPortal(<SongReading title={song.title || `Psalter ${song.number}`} lyrics={printed ? lyrics : transcriptLyrics}
          printed={printed} visibleReading={visibleReading} collapsible={false} desktop />, readingTarget)
        : <SongReading title={song.title || `Psalter ${song.number}`} lyrics={printed ? lyrics : transcriptLyrics}
          printed={printed} visibleReading={visibleReading} collapsible={!printed && allLyricsUnderlaid} />)}
      {!bookletError && printTranscriptLyrics.length > 0 && <section className="lyrics-transcript print-lyrics-transcript print-only" aria-label="Selected verses for printing">
        <h2>Lyrics transcript</h2>
        {printTranscriptLyrics.map((line, index) => <p key={`${index}-${line.kind}-${line.text}`}>{formatLyricTranscriptLine(line)}</p>)}
      </section>}
      {editorialUnderlay && <p className="editorial-underlay-note">{editorialUnderlay.info.note}</p>}
      {publishedVariant && <p className="published-stanza-note">{publishedVariant.info.note} {publishedVariant.info.sharedRefrainNote}</p>}
      <div className="score-endnotes">
      {rightsNotices.length > 0 && <aside className="source-rights-note" aria-label="Source and rights notices">
        {rightsNotices.map((notice) => <p key={notice}>{notice === 'Retained anthology text: CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/)'
          ? <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noreferrer">Retained anthology text: CC0 1.0</a>
          : notice}</p>)}
        {song.provenance?.licenseUrls.map((url) => <p key={url}><a href={url} target="_blank" rel="noreferrer">License: {url}</a></p>)}
      </aside>}
      {!presentationOnly && song.provenance && (printed && actionsTarget
        ? createPortal(<EditionCredits song={song} publishedVariant={publishedVariant} inSongMenu />, actionsTarget)
        : <EditionCredits song={song} publishedVariant={publishedVariant} />)}
      {printNotes.length > 0 && <p className="source-rights-note print-only">Notes: {printNotes.join(' · ')}</p>}
      {!presentationOnly && songbook && reportIdentity && <DeferredFeature load={loadIssueReporter} label="issue reporting" key={`issue-report:${songbook.id}:${song.id}`} featureProps={{ lyricDisplayNote: [lyricDisplayNote, sopranoVoiceId && sopranoEmphasis ? 'Soprano emphasis: on.' : undefined].filter(Boolean).join('\n') || undefined, context: {
        ...reportIdentity,
        parts: visibleVoices.map((index) => song.voices[index].id), versesPerTune: displayedStanzasPerGroup,
        printVerses: selectedPrintVerses, key: psalter143DisplayKey(song.id, song.abc, transpose) ?? psalter226DisplayKey(song.id, song.abc, transpose) ?? displayKey(song.abc, transpose) ?? 'Unknown',
        transpose, learnerAccidentals, scale, tempo, instrument,
        appVersion: __APP_VERSION__, build: __APP_BUILD__, corpusVersion: songbook.manifest.corpusVersion,
        sourceSha256: song.sourceSha256 ?? '',
      } }} />}
      {reportingEnabled && !presentationOnly && songbook && !reportIdentity && <aside className="issue-reporter" aria-label="Issue reporting">
        <div className="issue-reporter-intro">
          <h2>Issue reporting</h2>
          <p>Reporting is unavailable for this book or edition.</p>
        </div>
      </aside>}
      </div>
    </div>
  );
}
