import './presenter.css';
import type { SongbookSong } from '../../domain/songbook';
import type { primeGlassesAudio } from './audio';
import type { getStanzas } from './stanzas';

type Entry = [id: string, number: string, firstLine: string];
type Synth = NonNullable<Awaited<ReturnType<typeof primeGlassesAudio>>>;
type Mode = 'picker' | 'loading' | 'verse' | 'parts';
type AudioState = 'idle' | 'loading' | 'playing' | 'paused';
const byId = (id: string) => document.getElementById(id)!;
const screen = byId('screen');
let mode: Mode = 'picker';
let list: Entry[] = [];
let matches: number[] = [];
let resultPick = 0;
let query = '';
const pickerSearch = document.createElement('input');
pickerSearch.type = 'search';
pickerSearch.className = 'picker-search';
pickerSearch.placeholder = 'Search by number or first line';
pickerSearch.setAttribute('aria-label', 'Search by Psalter number or first line');
pickerSearch.setAttribute('enterkeyhint', 'search');
pickerSearch.autocomplete = 'off';
const pickerResults = document.createElement('div');
pickerResults.className = 'picker-results';
let pick = 0, partPick = 0, verse = 0, lyricPage = 0;
let song: SongbookSong | undefined;
let stanzas: ReturnType<typeof getStanzas> = [];
let voice: number | null = null;
let loadVersion = 0, audioVersion = 0;
let context: AudioContext | undefined;
let synth: Synth | undefined;
let audioState: AudioState = 'idle';
let error = '';
const backState = () => location.hash === '#song' || location.hash === '#parts';
const clamp = (index: number, count: number) => Math.min(Math.max(0, count - 1), Math.max(0, index));
const notice = (message: string) => { byId('status').textContent = message; };
const heading = (kicker: string, title: string) => {
  byId('kicker').textContent = kicker;
  byId('heading').textContent = title;
};
const elem = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className?: string) => {
  const item = document.createElement(tag);
  if (className) item.className = className;
  item.textContent = text;
  return item;
};
function control(label: string, className: string, active: boolean, action: () => void) {
  const button = elem('button', label, className);
  button.type = 'button';
  button.tabIndex = active ? 0 : -1;
  // Select may be a keyboard activation or a platform-issued, non-pointer click.
  // A physical mouse/touch activation has a nonzero click count and is ignored.
  button.addEventListener('click', event => { if (event.detail === 0) action(); });
  return button;
}
function showList(size: number, current: number, selected: number, make: (i: number, active: boolean) => HTMLButtonElement) {
  const pageSize = 4;
  const first = Math.floor(selected / pageSize) * pageSize;
  const end = Math.min(first + pageSize, size);
  screen.replaceChildren(...Array.from({ length: end - first }, (_, i) => make(first + i, first + i === current)));
  screen.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  return { first, end };
}
function renderPicker() {
  heading('OLDPSALTER · 1912', 'Choose a Psalter number');
  screen.setAttribute('aria-label', 'Psalter numbers');
  byId('help').textContent = '↑ at first: Search · ← → Jump · Select Open';
  if (!list.length) {
    screen.replaceChildren(elem('p', error || 'Loading Psalter numbers…', 'notice'));
    notice('');
    return;
  }
  if (!screen.contains(pickerSearch)) screen.replaceChildren(pickerSearch, pickerResults);
  renderPickerResults(true);
}
const searchWords = (text: string) =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function updateMatches() {
  const numberQuery = query.match(/^(?:psal(?:m|ter)\s*)?#?\s*(\d+)$/i)?.[1];
  const words = searchWords(query);
  matches = [];
  const prefixes: number[] = [];
  list.forEach(([, number, firstLine], index) => {
    if (numberQuery) {
      const base = number.match(/^\d+/)?.[0];
      if (base === numberQuery) matches.push(index);
      else if (base?.startsWith(numberQuery)) prefixes.push(index);
    } else if (!query || (words && searchWords(firstLine).includes(words))) matches.push(index);
  });
  matches = matches.concat(prefixes);
}

function renderPickerResults(focus: boolean) {
  const pageSize = 3;
  const start = Math.floor(resultPick / pageSize) * pageSize;
  const rows = matches.slice(start, start + pageSize).map((index, row) => {
    const [, number, firstLine] = list[index];
    const button = control('', 'pick', start + row === resultPick, () => { pick = index; void openSong(); });
    button.append(elem('span', number, 'number'), elem('span', firstLine, 'first'));
    return button;
  });
  pickerResults.replaceChildren(...(rows.length ? rows : [elem('p', 'No matching Psalter settings.', 'notice')]));
  if (focus) (pickerResults.querySelector<HTMLButtonElement>('[tabindex="0"]') ?? pickerSearch).focus({ preventScroll: true });
  notice(error || (matches.length ? `${resultPick + 1} / ${matches.length} ${query ? 'matches' : 'settings'}` : ''));
}

function readSearch() {
  const next = pickerSearch.value.trim();
  if (mode !== 'picker' || next === query) return;
  query = next;
  error = '';
  updateMatches();
  resultPick = query ? 0 : clamp(pick, matches.length);
  renderPickerResults(false);
}
function clearSearch() {
  pickerSearch.value = '';
  readSearch();
  renderPickerResults(true);
}
pickerSearch.addEventListener('input', readSearch);
pickerSearch.addEventListener('change', readSearch);
async function openSong() {
  if (mode !== 'picker' || !list[pick]) return;
  const entry = list[pick];
  history.pushState(null, '', '#song');
  mode = 'loading';
  const request = ++loadVersion;
  error = '';
  heading('OLDPSALTER · 1912', `Psalter ${entry[1]}`);
  screen.replaceChildren(elem('p', 'Loading verses…', 'notice'));
  byId('help').textContent = 'Back · Song picker';
  notice('');
  try {
    const [{ loadLegacyPsalterSong }, { getStanzas }] = await Promise.all([
      import('../../data/legacyPsalterCatalog'), import('./stanzas'),
    ]);
    const selected = await loadLegacyPsalterSong(entry[0]);
    if (request !== loadVersion) return;
    if (!selected) throw new Error('Song unavailable');
    song = selected;
    stanzas = getStanzas(selected);
    verse = lyricPage = 0;
    voice = null;
    mode = 'verse';
    renderVerse();
  } catch {
    if (request !== loadVersion) return;
    error = 'Song unavailable. Try selecting it again.';
    goBack();
  }
}
function renderVerse() {
  if (!song) return;
  const entry = list[pick];
  heading(`PSALTER ${entry[1]} · 1912`, song.tune || song.title || 'The Psalter');
  screen.setAttribute('aria-label', 'Current verse');
  const current = stanzas[verse];
  const box = elem('div'); box.id = 'lyrics';
  const words = elem('p', current?.lines?.join('\n') || current?.text || 'Lyrics unavailable for this setting.');
  words.id = 'verse';
  words.setAttribute('aria-live', 'polite');
  box.append(words);
  const preview = elem('p'); preview.id = 'preview';
  const next = control('Next verse', 'verse-control', true, () => turnVerse(1));
  screen.replaceChildren(box, preview, next);
  let remaining = '';
  if (words.offsetHeight > box.clientHeight) {
    if (current?.text) words.textContent = current.text;
    words.style.fontSize = '26px';
    // Never reduce text below the display minimum or hide lyrics behind a scroller.
    const tokens = words.textContent!.split(/\s+/);
    const pages = [];
    while (tokens.length) {
      let left = 1, right = tokens.length;
      while (left < right) {
        const pivot = Math.ceil((left + right) / 2);
        words.textContent = tokens.slice(0, pivot).join(' ');
        if (words.offsetHeight <= box.clientHeight) left = pivot;
        else right = pivot - 1;
      }
      pages.push(tokens.splice(0, left).join(' '));
    }
    words.textContent = pages[clamp(lyricPage, pages.length)];
    remaining = pages[lyricPage + 1] ?? '';
  }
  next.dataset.more = remaining ? 'true' : 'false';
  preview.textContent = remaining || (stanzas[verse + 1] ? `Next: ${stanzas[verse + 1].lines?.[0] ?? stanzas[verse + 1].text}` : '');
  next.textContent = verse + 1 < stanzas.length ? `Verse ${current?.number ?? 1} · ${verse + 1}/${stanzas.length} · Next ›`
    : current ? `Verse ${current.number} · ${verse + 1}/${stanzas.length} · Last` : 'No lyrics';
  next.focus({ preventScroll: true });
  updateTransport();
}
function updateTransport() {
  if (mode !== 'verse') return;
  const lyricsControl = screen.querySelector<HTMLButtonElement>('.verse-control');
  byId('help').textContent = `← → Verse · ↓ Play/pause · ↑ ${lyricsControl?.dataset.more === 'true' ? 'More lyrics' : 'Part'} · Back`;
  const state = { idle: 'Ready', loading: 'Preparing piano…', playing: 'Playing', paused: 'Paused' }[audioState];
  notice(error || `${state} · ${voice === null ? 'All parts' : song?.voices[voice]?.name || song?.voices[voice]?.id || 'Part'}`);
}
const parts = () => [{ label: 'All parts', index: null }, ...(song?.voices ?? []).map((part, index) => ({ label: part.name || part.id, index }))];
function renderParts() {
  heading(`PSALTER ${list[pick][1]}`, 'Choose a playback part');
  screen.setAttribute('aria-label', 'Playback parts');
  byId('help').textContent = '↑ ↓ Choose · Select Apply · Back';
  const available = parts();
  const { first, end } = showList(available.length, partPick, partPick, (index, active) =>
    control(available[index].label + (available[index].index === voice ? ' · Current' : ''), 'part', active, () => {
      const choice = available[index].index;
      if (choice !== voice) { stopAudio(); voice = choice; }
      goBack();
    }));
  const range = end - first === 1 ? String(end) : `${first + 1}–${end}`;
  notice(end < available.length ? `${range} of ${available.length} · ↓ More parts`
    : first > 0 ? `${range} of ${available.length} · ↑ Previous parts` : '');
}
function stopAudio() {
  audioVersion++;
  synth?.stop();
  synth = undefined;
  audioState = 'idle';
}
function finished() {
  if (mode !== 'verse' || audioState !== 'playing') return;
  if (verse + 1 >= stanzas.length) {
    audioState = 'idle';
    updateTransport();
    return;
  }
  verse++;
  lyricPage = 0;
  renderVerse();
  synth?.start(); // Same already-rendered verse; natural end is the time source.
}
function turnVerse(delta: number) {
  const next = clamp(verse + delta, stanzas.length);
  if (next === verse) return;
  const previous = audioState;
  if (synth && (previous === 'playing' || previous === 'paused')) synth.stop();
  error = '';
  verse = next;
  lyricPage = 0;
  if (previous === 'playing') synth?.start();
  if (previous === 'paused') audioState = 'idle';
  renderVerse();
}
async function togglePlay() {
  if (!song) return;
  error = '';
  if (audioState === 'loading') { stopAudio(); return updateTransport(); }
  if (audioState === 'playing') { synth?.pause(); audioState = 'paused'; return updateTransport(); }
  if (audioState === 'paused') { synth?.resume(); audioState = 'playing'; return updateTransport(); }
  if (synth) {
    synth.start();
    audioState = 'playing';
    return updateTransport();
  }
  const request = ++audioVersion;
  audioState = 'loading';
  updateTransport();
  try {
    context ??= new AudioContext();
    await context.resume();
    const { primeGlassesAudio } = await import('./audio');
    if (request !== audioVersion) return;
    const prepared = await primeGlassesAudio(song, voice, context, () => { if (request === audioVersion) finished(); }, () => request === audioVersion);
    if (!prepared || request !== audioVersion) return;
    synth = prepared;
    synth.start();
    audioState = 'playing';
    updateTransport();
  } catch {
    if (request !== audioVersion) return;
    stopAudio();
    error = 'Audio unavailable. Press ↓ to retry.';
    updateTransport();
  }
}
function goBack() { if (backState()) history.back(); }
window.addEventListener('popstate', () => {
  if (location.hash === '#song' && mode === 'parts') { mode = 'verse'; renderVerse(); return; }
  if (mode !== 'picker') {
    loadVersion++;
    stopAudio();
    song = undefined;
    mode = 'picker';
    resultPick = clamp(matches.indexOf(pick), matches.length);
    renderPicker();
  }
});
window.addEventListener('pagehide', stopAudio);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && audioState === 'playing') {
    synth?.pause();
    audioState = 'paused';
    updateTransport();
  }
});
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape'].includes(event.key)) return;
  const key = event.key;
  if (mode === 'picker' && list.length) {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (event.target === pickerSearch) {
      // The composer and browser own text editing, including left/right caret movement.
      if (key === 'Enter' || key === 'Escape' || key === 'ArrowDown') {
        event.preventDefault();
        if (event.repeat) return;
        readSearch();
        if (key === 'Escape') clearSearch();
        else if (key === 'ArrowDown' && matches.length) renderPickerResults(true);
        else if (key === 'Enter' && matches.length) { pick = matches[resultPick]; void openSong(); }
      }
      return;
    }
    if (key === 'Enter' && event.target instanceof HTMLButtonElement && !event.repeat) return;
    event.preventDefault();
    if ((key === 'Enter' || key === 'Escape') && event.repeat) return;
    if (key === 'Escape') clearSearch();
    else if (key === 'ArrowUp' && resultPick === 0) pickerSearch.focus({ preventScroll: true });
    else if (key === 'Enter' && matches.length) { pick = matches[resultPick]; void openSong(); }
    else {
      const delta = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -24, ArrowRight: 24 }[key];
      if (delta && matches.length) {
        resultPick = clamp(resultPick + delta, matches.length);
        if (!query) pick = matches[resultPick];
        error = '';
        renderPickerResults(true);
      }
    }
    return;
  }
  if (key === 'Enter' && event.target instanceof HTMLButtonElement && !event.repeat) return; // Native Select, exactly once.
  event.preventDefault();
  if ((key === 'Enter' || key === 'Escape' || (mode === 'verse' && key === 'ArrowDown')) && event.repeat) return;
  if (key === 'Escape') return goBack();
  if (mode === 'parts') {
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      partPick = clamp(partPick + (key === 'ArrowUp' ? -1 : 1), parts().length);
      renderParts();
    } else if (key === 'ArrowLeft') goBack();
  } else if (mode === 'verse') {
    if (key === 'ArrowLeft') turnVerse(-1);
    else if (key === 'ArrowRight' || key === 'Enter') turnVerse(1);
    else if (key === 'ArrowDown') void togglePlay();
    else if (key === 'ArrowUp') {
      if (screen.querySelector<HTMLButtonElement>('.verse-control')?.dataset.more === 'true') { lyricPage++; renderVerse(); return; }
      if (audioState === 'playing') { synth?.pause(); audioState = 'paused'; }
      else if (audioState === 'loading') stopAudio();
      partPick = parts().findIndex(part => part.index === voice);
      history.pushState(null, '', '#parts');
      mode = 'parts';
      renderParts();
    }
  }
});
if (backState()) history.replaceState(null, '', location.pathname + location.search);
fetch('/glasses/catalog.json').then(response => {
  if (!response.ok) throw new Error('Catalog unavailable');
  return response.json() as Promise<Entry[]>;
}).then(rows => { list = rows; updateMatches(); renderPicker(); }, () => {
  error = 'Psalter numbers unavailable. Reopen to retry.';
  renderPicker();
});
