import { useEffect, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react';
import { isPianoInstrument, isSustainLevel, pianoSustain, setPianoSustain, sustainLevels } from './pianoSustain';
import type { SongbookSong } from '../../domain/songbook';
import { NOTATION_KEYBOARD_HELP } from './playbackNotationControls';
import { instruments, isOptionalInstrument } from './instruments';
import type { Instrument } from './instruments';
import type { useOptionalInstrument } from './useOptionalInstrument';
import type { useMidiOutput } from './useMidiOutput';
import { midiModels, midiProfile, midiTone, midiToneGroups, midiToneUsesPianoSustain, setMidiProfile, setMidiTone } from './midiTones';
import { midiSustain, setMidiSustain } from './midiSustain';
import { panelEffectCopyEnabled, panelEffectLabels, setPanelEffectCopy } from './midiPanelEffects';
import { panelToneSnapshot, selectPanelEffectChannel, selectPanelInput, startPanelFollowing, stopPanelFollowing, subscribePanelTone } from './midiPanelTone';

import './midiSettings.css';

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
  autoTempo: boolean;
  setTempo: (value: number | undefined) => void;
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
  tempo, autoTempo, tempoUnit, tempoAriaUnit, setTempo, sopranoVoiceId, sopranoEmphasis, sopranoEmphasisHelpId,
  setSopranoEmphasis, instrument, optionalInstrument, midi, changeInstrument,
  voices, voiceStructure, visibleVoices, allVoiceIndexes, setVisibleVoices, toggleVoice, stop,
}: ScoreSettingsControlsProps) {

  const displayedKeyLabel = displayedKey.replace(/^([A-G])([b#])(?=\s|$)/, (_, tonic: string, accidental: string) =>
    tonic + (accidental === 'b' ? '♭' : '♯'));
  const displayedVerseCount = displayedStanzasPerGroup === 0 ? '0 · Music only'
    : unsplitHymnLyrics ? 'All lyric rows'
    : displayedStanzasPerGroup === maxStanzasPerGroup ? 'All (' + displayedStanzasPerGroup + ')'
    : String(displayedStanzasPerGroup);
  return <>
    <div className="score-settings-grid">
      <div className="control-group displayed-key" aria-live="polite">
        <span>Displayed key</span>
        <output>{displayedKeyLabel}</output>
      </div>
      <div className="control-group">
        <label htmlFor="transpose">Transpose</label>
        <div className="stepper">
          <button type="button" aria-label="Transpose down one semitone" disabled={transpose === transposeMin} onClick={() => { stop(); setTranspose((value) => Math.max(transposeMin, value - 1)); }}>−</button>
          <output id="transpose">{transpose > 0 ? `+${transpose}` : transpose} {Math.abs(transpose) === 1 ? 'semitone' : 'semitones'}</output>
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
        <label htmlFor="tempo">Tempo: {tempo} {tempoUnit} <span>{autoTempo ? 'Auto' : 'Fixed'}</span></label>
        <input id="tempo" type="range" min="30" max="180" step="1" value={tempo} aria-valuetext={`${tempo} ${tempoAriaUnit}`} onChange={(event) => { stop(); setTempo(Number(event.target.value)); }} />
        {!autoTempo && <button type="button" onClick={() => { stop(); setTempo(undefined); }}>Use song tempos</button>}
      </div>
      {sopranoVoiceId && <div className="soprano-emphasis-control">
        <label><input type="checkbox" checked={sopranoEmphasis} aria-describedby={sopranoEmphasisHelpId} onChange={event => { stop(); setSopranoEmphasis(event.target.checked); }} />Emphasize soprano</label>
        <small id={sopranoEmphasisHelpId}>Softens the other parts while soprano is selected. Applies when you press Play.</small>
      </div>}
      <div className="control-group instrument-control">
        {!midi.output && <>
          <label htmlFor="instrument">Instrument</label>
          <select id="instrument" value={instrument} disabled={midi.pending} onChange={(event) => changeInstrument(event.target.value as Instrument)}>
            {Object.entries(instruments).map(([value, config]) => <option key={value} value={value}>{config.label}{config.optional ? ' · download on demand' : ''}</option>)}
          </select>
        </>}
        {!midi.output && isPianoInstrument(instrument) && <PianoSustainControl key={instrument} instrument={instrument} />}
        <div className="midi-field">
          <label htmlFor={settingsId + '-play-count'}>Playback count</label>
          <select id={settingsId + '-play-count'} value={midi.count} aria-describedby={settingsId + '-play-count-help'} onChange={e => midi.chooseCount(Number(e.target.value))}>
            {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
          <small id={settingsId + '-play-count-help'}>Total plays on the next Play. Repeats start from the beginning.</small>
        </div>
        <MidiControls {...midi} stop={stop} />
        {!midi.output && isOptionalInstrument(instrument) && <div className="instrument-download">
          <p>{optionalInstrument.message}</p>
          {instrument === 'concertGrand' && !optionalInstrument.message &&
            <button type="button" className="text-button" onClick={optionalInstrument.retryDownload}>Download for offline use (19.6 MB)</button>}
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
      <p>Auto-scroll keeps the playing notes in view. If you scroll, tap Resume to rejoin. Pinch or use Score size to zoom.</p>
    </div>
  </>;
}

function MidiControls({ output, access, outputs, pending, message, select, connect, stop }: ReturnType<typeof useMidiOutput> & { stop: () => void }) {
  const available = window.isSecureContext && !!navigator.requestMIDIAccess;
  return <section className="midi-settings" aria-labelledby="midi-settings-title">
    <h3 id="midi-settings-title">MIDI keyboard</h3>
    {!available ? <small>MIDI needs a compatible browser on HTTPS.</small>
      : !access ? <button type="button" className="text-button midi-connect" disabled={pending} onClick={connect}>
        {pending ? 'Connecting…' : 'Connect MIDI keyboard'}
      </button> : <>
        <div className="midi-field">
          <label htmlFor="midi-output">Playback output</label>
          <select id="midi-output" value={output?.id ?? ''} onChange={e => { stopPanelFollowing(); select(outputs.find(o => o.id === e.target.value)); }}>
            <option value="">This device</option>
            {outputs.map((o, i) => <option key={o.id} value={o.id}>{o.name || `MIDI output ${i+1}`}</option>)}
          </select>
        </div>
        {output && <MidiKeyboardControls key={output.id} access={access} output={output} stop={stop} />}
        {!output && !message && <small role="status">{outputs.length ? 'Choose your keyboard above.' : 'Connect your keyboard by USB.'}</small>}
      </>}
    {message && <small role="status">{message}</small>}
  </section>;
}

function PianoSustainControl({ instrument }: { instrument: Parameters<typeof pianoSustain>[0] }) {
  const [level, setLevel] = useState(() => pianoSustain(instrument));
  return <>
    <label htmlFor="piano-sustain">Piano sustain</label>
    <select id="piano-sustain" value={level} aria-describedby="piano-sustain-help" onChange={event => {
      const next = Number(event.target.value);
      if (isSustainLevel(next)) { setPianoSustain(instrument, next); setLevel(next); }
    }}>
      {sustainLevels.map((label, index) => <option key={label} value={index}>{label}</option>)}
    </select>
    <small id="piano-sustain-help">Change how long this piano rings on the next Play.</small>
  </>;
}

function MidiKeyboardControls({ access, output, stop }: {
  access: MIDIAccess; output: MIDIOutput; stop: () => void;
}) {
  const [, refresh] = useState(0);
  const model = midiProfile(output), tone = midiTone(output);
  const casio = model === 'px-s3000', yamaha = model === 'yamaha-p70';
  const p71 = model === 'yamaha-p71';
  const kawai = model === 'kawai-es120', roland = model === 'roland-fpx';
  const models = midiModels(output), groups = midiToneGroups(model);
  const panel = useSyncExternalStore(subscribePanelTone, panelToneSnapshot);
  const pianoSustain = midiToneUsesPianoSustain(output);
  useEffect(() => { startPanelFollowing(access, output); }, [access, output, tone]);
  return <>
    {casio && <small role="status">{panel.capturedTone
      ? 'Casio tone captured for the next Play or Shuffle.'
      : 'Reselect a tone on your Casio to match it. Until then, the MIDI playback tone stays unchanged.'}</small>}
    {roland && <small role="status">Uses the tone selected on the Roland (MIDI channel 4).</small>}
    {groups.length > 0 && <div className="midi-field">
      <label htmlFor="midi-tone">Keyboard tone</label>
      <select id="midi-tone" value={tone} aria-describedby="midi-tone-status" onChange={event => {
        setMidiTone(output, event.target.value);
        startPanelFollowing(access, output);
        refresh(value => value + 1);
      }}>
        <option value="">Keep current tone</option>
        {groups.map(([group, , choices]) => <optgroup key={group} label={group}>
          {choices.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </optgroup>)}
      </select>
      <div className="midi-tone-status" id="midi-tone-status" role="status">{kawai ? 'Use Multi-timbral Off on the ES120. Tone changes apply on the next Play.'
          : p71 && !tone ? 'Choose a P-71 tone to use on the next Play.'
          : yamaha && !tone ? 'Choose a Yamaha tone to use on the next Play.' : 'Applies on the next Play.'}
      </div>
    </div>}
    <div className="midi-field">
      <label><input type="checkbox" checked={panelEffectCopyEnabled(output)} onChange={event => {
        setPanelEffectCopy(output, event.currentTarget.checked);
        startPanelFollowing(access, output);
        refresh(value => value + 1);
      }} /> Copy keyboard effects</label>
      {panelEffectCopyEnabled(output) && <small role="status">
        {panelEffectLabels(output).length ? 'Captured: ' + panelEffectLabels(output).join(', ') + '.'
          : panel.failed ? 'Could not open the MIDI input. Reconnect it and try again.'
          : panel.opening ? 'Opening MIDI input.'
          : panel.input ? 'Adjust an effect on your keyboard, then press Play.'
          : panel.choices?.length ? 'Choose the input for this keyboard.'
          : 'No MIDI input found. For a cable adapter, connect the piano’s MIDI OUT to the adapter’s MIDI IN.'}
      </small>}
      <small>Copies only supported effects your keyboard sends over MIDI, not the full panel, tone, volume or pedal settings. Turning it off stops copying without resetting the keyboard.</small>
    </div>
    {(casio || panelEffectCopyEnabled(output)) && !!panel.choices?.length && <div className="midi-field">
      <label htmlFor="midi-panel-input">Keyboard input</label>
      <select id="midi-panel-input" value={panel.selected ?? ''} onChange={event => selectPanelInput(output, event.target.value)}>
        <option value="">Match automatically</option>
        {panel.choices.map((port, i) => <option key={port.id} value={port.id}>{port.name || 'MIDI input'} ({i + 1})</option>)}
      </select>
    </div>}
    {(casio || panelEffectCopyEnabled(output)) && panel.input && <div className="midi-field">
      <label htmlFor="midi-effect-channel">Keyboard transmit channel</label>
      <select id="midi-effect-channel" value={panel.effectChannel ?? 0} onChange={e => selectPanelEffectChannel(output, Number(e.target.value))}>
        {Array.from({length: 16}, (_, i) => <option key={i} value={i}>{i + 1}</option>)}
      </select>
    </div>}
    {models.length > 1 && <details id="midi-setup" className="midi-setup">
      <summary>{!casio && models.length === 2 ? 'Set up a Casio PX-S3000' : 'Keyboard setup'}</summary>
      <div className="midi-field">
        <label htmlFor="midi-model">Keyboard model</label>
        <select id="midi-model" value={model} onChange={event => {
          if (event.target.value !== model) stop();
          setMidiProfile(output, event.target.value);
          startPanelFollowing(access, output);
          refresh(value => value + 1);
        }}>
          {models.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <small>{p71 ? 'Connect by USB TO HOST. The voice map uses Yamaha’s P-45 reference.'
          : yamaha ? 'Connect the adapter’s MIDI OUT to the Yamaha’s MIDI IN.'
          : kawai ? 'If changed, use FUNCTION + C♯2 for Multi-timbral Off, then FUNCTION + C3 for channel 1.'
          : !casio ? 'Pick your exact model, or leave it on Generic.' : 'Select Generic to use the keyboard’s own sound.'}</small>
      </div>
    </details>}
    <div className="midi-play-options">
      <MidiSustainControl key={model + ':' + tone + ':' + pianoSustain} output={output} isPiano={pianoSustain} />
    </div>
  </>;
}

function MidiSustainControl({ output, isPiano }: { output: MIDIOutput; isPiano: boolean }) {
  const [level, setLevel] = useState(() => midiSustain(output, isPiano));
  return <div className="midi-field">
    <label htmlFor="midi-sustain">MIDI sustain</label>
    <select id="midi-sustain" value={level} onChange={event => {
      const next = Number(event.target.value);
      if (isSustainLevel(next)) { setMidiSustain(output, next); setLevel(next); }
    }}>
      {sustainLevels.map((label, index) => <option key={label} value={index}>{label}</option>)}
    </select>
  </div>;
}
