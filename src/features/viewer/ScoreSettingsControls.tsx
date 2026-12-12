import { useState, type Dispatch, type SetStateAction } from 'react';
import { setWarmGrandPedal, warmGrandPedalEnabled } from './warmGrandPedalPreference';
import type { SongbookSong } from '../../domain/songbook';
import { NOTATION_KEYBOARD_HELP } from './playbackNotationControls';
import { instruments, isOptionalInstrument } from './instruments';
import type { Instrument } from './instruments';
import type { useOptionalInstrument } from './useOptionalInstrument';
import type { MidiTone, useMidiOutput } from './useMidiOutput';

const voiceName = (id: string, name: string | undefined, index: number) => {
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

interface ScoreSettingsControlsProps {
  settingsId: string;
  displayedKey: string;
  transpose: number;
  transposeMin: number;
  transposeMax: number;
  setTranspose: Dispatch<SetStateAction<number>>;
  learnerAccidentals: boolean;
  setLearnerAccidentals: (value: boolean) => void;
  hasLyrics: boolean;
  unsplitHymnLyrics: boolean;
  needsAllPartsForVerseGroups: boolean;
  displayedStanzasPerGroup: number;
  maxStanzasPerGroup: number;
  setStanzasPerGroup: (value: number) => void;
  tempo: number;
  tempoUnit: string;
  tempoAriaUnit: string;
  setTempo: (value: number) => void;
  sopranoVoiceId?: string;
  sopranoEmphasis: boolean;
  sopranoEmphasisHelpId: string;
  setSopranoEmphasis: (value: boolean) => void;
  instrument: Instrument;
  optionalInstrument: ReturnType<typeof useOptionalInstrument>;
  midi: ReturnType<typeof useMidiOutput>;
  changeInstrument: (instrument: Instrument) => void;
  voices: SongbookSong['voices'];
  voiceStructure: SongbookSong['voiceStructure'];
  visibleVoices: readonly number[];
  allVoiceIndexes: number[];
  setVisibleVoices: (voices: number[]) => void;
  toggleVoice: (index: number) => void;
  stop: () => void;
}

/** Score-only controls are not needed to open, navigate, or play a song. */
export function ScoreSettingsControls({
  settingsId, displayedKey, transpose, transposeMin, transposeMax, setTranspose,
  learnerAccidentals, setLearnerAccidentals, hasLyrics, unsplitHymnLyrics,
  needsAllPartsForVerseGroups, displayedStanzasPerGroup, maxStanzasPerGroup, setStanzasPerGroup,
  tempo, tempoUnit, tempoAriaUnit, setTempo, sopranoVoiceId, sopranoEmphasis, sopranoEmphasisHelpId,
  setSopranoEmphasis, instrument, optionalInstrument, midi, changeInstrument,
  voices, voiceStructure, visibleVoices, allVoiceIndexes, setVisibleVoices, toggleVoice, stop,
}: ScoreSettingsControlsProps) {
  const [pedal, setPedal] = useState(warmGrandPedalEnabled);
  const displayedVerseCount = displayedStanzasPerGroup === 0 ? '0 · Music only'
    : unsplitHymnLyrics ? 'All lyric rows'
    : displayedStanzasPerGroup === maxStanzasPerGroup ? 'All (' + displayedStanzasPerGroup + ')'
    : String(displayedStanzasPerGroup);
  return <>
    <div className="score-settings-grid">
      <div className="control-group displayed-key" aria-live="polite">
        <span>Displayed key</span>
        <output>{displayedKey}</output>
      </div>
      <div className="control-group">
        <label htmlFor="transpose">Transpose</label>
        <div className="stepper">
          <button type="button" aria-label="Transpose down one semitone" disabled={transpose === transposeMin} onClick={() => { stop(); setTranspose((value) => Math.max(transposeMin, value - 1)); }}>−</button>
          <output id="transpose">{transpose > 0 ? `+${transpose}` : transpose} semitones</output>
          <button type="button" aria-label="Transpose up one semitone" disabled={transpose === transposeMax} onClick={() => { stop(); setTranspose((value) => Math.min(transposeMax, value + 1)); }}>+</button>
        </div>
      </div>
      <div className="learner-accidentals-control">
        <label>
          <input
            type="checkbox"
            checked={learnerAccidentals}
            onChange={(event) => { stop(); setLearnerAccidentals(event.target.checked); }}
          />
          Repeat sharps and flats beside notes
        </label>
      </div>
      {hasLyrics && <div className="control-group">
        <span id={settingsId + '-verses-label'}>{unsplitHymnLyrics ? 'Lyric display' : 'Verses per repeated tune'}</span>
        <div className="stepper verse-stepper" role="group" aria-labelledby={settingsId + '-verses-label'} aria-describedby={unsplitHymnLyrics ? settingsId + '-lyric-help' : undefined}>
          <button type="button" aria-label="Show one fewer verse per tune" disabled={displayedStanzasPerGroup === 0} onClick={() => setStanzasPerGroup(Math.max(0, displayedStanzasPerGroup - 1))}>−</button>
          <output aria-label="Verses per repeated tune">{displayedVerseCount}</output>
          <button type="button" aria-label="Show one more verse per tune" disabled={displayedStanzasPerGroup >= maxStanzasPerGroup} onClick={() => setStanzasPerGroup(Math.min(maxStanzasPerGroup, displayedStanzasPerGroup + 1))}>+</button>
        </div>
        {unsplitHymnLyrics && <p id={`${settingsId}-lyric-help`} className="print-verse-help">This source’s note-aligned lyrics cannot yet be separated reliably. Music only hides these rows; the lyrics transcript remains available.</p>}
        {needsAllPartsForVerseGroups && <p className="print-verse-help">Verse grouping requires All parts. With fewer parts selected, the current lyrics stay together and the full text remains in the transcript.</p>}
      </div>}
      <div className="control-group range-control">
        <label htmlFor="tempo">Tempo: {tempo} {tempoUnit}</label>
        <input id="tempo" type="range" min="40" max="180" step="5" value={tempo} aria-valuetext={`${tempo} ${tempoAriaUnit}`} onChange={(event) => { stop(); setTempo(Number(event.target.value)); }} />
      </div>
      {sopranoVoiceId && <div className="soprano-emphasis-control">
        <label><input type="checkbox" checked={sopranoEmphasis} aria-describedby={sopranoEmphasisHelpId} onChange={event => { stop(); setSopranoEmphasis(event.target.checked); }} />Emphasize soprano</label>
        <small id={sopranoEmphasisHelpId}>Softens the other parts while soprano is selected. Applies when you press Play.</small>
      </div>}
      <div className="control-group instrument-control">
        <label htmlFor="instrument">Instrument</label>
        <select id="instrument" value={instrument} disabled={!!midi.output || midi.pending} onChange={(event) => changeInstrument(event.target.value as Instrument)}>
          {Object.entries(instruments).map(([value, config]) => <option key={value} value={value}>{config.label}{config.optional ? ' · download on demand' : ''}</option>)}
        </select>
        {instrument === 'warmGrand' && !midi.output && <label className="warm-grand-pedal">
          <input type="checkbox" checked={pedal} onChange={event => {
            const value = event.currentTarget.checked;
            stop();
            setWarmGrandPedal(value);
            setPedal(value);
          }} /> Sustain pedal
        </label>}
        <MidiControls {...midi} />
        {!midi.output && isOptionalInstrument(instrument) && <div className="instrument-download">
          <p>{optionalInstrument.message}</p>
          {optionalInstrument.busy && <button type="button" className="text-button" onClick={stop}>Cancel download</button>}
          {optionalInstrument.retry && <button type="button" className="text-button" onClick={optionalInstrument.retryDownload}>Retry download</button>}
        </div>}
      </div>
    </div>
    {voices.length > 0 && (
      <fieldset className="voice-controls">
        <legend>Visible and audible parts</legend>
        {voiceStructure === 'chordal-staves' || voiceStructure === 'mixed-parts'
          ? <p className="voice-structure-note">This edition keeps the source’s chordal staves and any supplemental voices. Part buttons select those written layers.</p>
          : voiceStructure === 'melody'
            ? <p className="voice-structure-note">This edition contains the melody and its source chord symbols. Playback follows the written melody.</p> : null}
        <button type="button" className="text-button" onClick={() => { stop(); setVisibleVoices(allVoiceIndexes); }}>All parts</button>
        <div>
          {voices.map((voice, index) => {
            const label = voiceName(voice.id, voice.name, index);
            return (
              <span className="voice-control-item" key={`${voice.id}-${index}`}>
                <label>
                  <input type="checkbox" checked={visibleVoices.includes(index)} onChange={() => toggleVoice(index)} />
                  {label}
                </label>
                <button type="button" className="voice-only-button" aria-label={`Show only ${label}`} onClick={() => { stop(); setVisibleVoices([index]); }}>Only</button>
              </span>
            );
          })}
        </div>
      </fieldset>
    )}
    <div className="score-help">
      <h3>Playing from a note</h3>
      <p>Tap a note to set the next Play start without interrupting playback.</p>
      <details className="playback-keyboard-help"><summary>Keyboard note selection</summary><p>{NOTATION_KEYBOARD_HELP} Changes apply the next time you press Play.</p></details>
      <p>Follow scrolls with playback. If you scroll, tap Resume to rejoin. Pinch or use Score size to zoom.</p>
    </div>
  </>;
}

function MidiControls({ output, access, outputs, pending, message, select, connect, count, chooseCount, tone, chooseTone }: ReturnType<typeof useMidiOutput>) {
  return !window.isSecureContext || !navigator.requestMIDIAccess
    ? <small>MIDI requires Web MIDI and HTTPS.</small>
    : <>
      {!access ? <button type="button" className="text-button" disabled={pending} onClick={connect}>
        {pending ? 'Connecting…' : 'Connect MIDI keyboard'}
      </button> : <>
        <label htmlFor="midi-output">Playback output</label>
        <select id="midi-output" value={output?.id ?? ''} onChange={e => select(outputs.find(o => o.id === e.target.value))}>
          <option value="">This device</option>
          {outputs.map((o, i) => <option key={o.id} value={o.id}>{o.name || `MIDI output ${i+1}`}</option>)}
        </select>
        {output && <>
          <label htmlFor="midi-count">Playback count</label>
          <select id="midi-count" value={count} onChange={e => chooseCount(Number(e.target.value))}>
            {Array.from({length: 10}, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
          <small>Total plays. After the first, restart at the beginning.</small>
          <label htmlFor="midi-tone">Keyboard tone</label>
          <select id="midi-tone" value={tone} onChange={e => chooseTone(e.target.value as MidiTone)}>
            <option value="">Keep current tone</option>
            <optgroup label="Casio PX-S3000">
              <option value="concert">Grand Piano Concert</option>
              <option value="mellow">Grand Piano Mellow</option>
            </optgroup>
          </select>
        </>}
        {!message && <small role="status">{output ? 'Channel 1. Keep this page visible.' :
          outputs.length ? 'Choose a keyboard.' : 'Connect a keyboard by USB.'}</small>}
      </>}
      {message && <small role="status">{message}</small>}
    </>;
}
