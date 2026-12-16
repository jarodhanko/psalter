import { capturedPanelTone, isCasioPanelPort, isMidiToneEcho, isPxS3000Name, midiTone, setCapturedPanelTone, type PanelTone } from './midiTones';

import { capturePanelEffect, clearPanelEffects } from './midiPanelEffects';

// A single foreground reader can select one MIDI output. The listener lives
// across Settings close/open and song navigation; only opt-in opens an input.
type Snapshot = { input?: MIDIInput; choices?: MIDIInput[]; captured?: PanelTone; opening?: boolean; failed?: boolean };
type Binding = { input: MIDIInput; open: () => void; dispose: () => void; opening: boolean; failed?: boolean };
let state: Snapshot = {};
const listeners = new Set<() => void>();
export const subscribePanelTone = (callback: () => void) => {
  listeners.add(callback);
  return () => { listeners.delete(callback); };
};
export const panelToneSnapshot = () => state;
function publish(next: Snapshot) {
  state = next;
  for (const callback of listeners) callback();
}

const isOnline = (port: MIDIPort) => port.state === 'connected';

type Session = {
  access: MIDIAccess; output: MIDIOutput; selected: string; binding?: Binding;
  update: () => void; wake: () => void; suspended?: boolean;
};
let current: Session | undefined;
const selectionKey = (port: MIDIOutput) => 'psalter.midi.panelInput.' + port.id;
const selectedInputs = new WeakMap<MIDIOutput, string>();
function selectedInput(output: MIDIOutput) {
  try { return selectedInputs.get(output) ?? localStorage.getItem(selectionKey(output)) ?? ''; }
  catch { return selectedInputs.get(output) ?? ''; }
}

function detach(session: Session) {
  const previous = session.binding;
  session.binding = undefined;
  setCapturedPanelTone(session.output);
  clearPanelEffects(session.output);
  previous?.dispose();
}
export function stopPanelFollowing() {
  const previous = current;
  if (!previous) return;
  current = undefined;
  previous.access.removeEventListener('statechange', previous.update);
  window.removeEventListener('pagehide', suspendPanelFollowing);
  window.removeEventListener('pageshow', previous.wake);
  detach(previous);
  publish({});
}
function suspendPanelFollowing() {
  if (current) {
    current.suspended = true;
    detach(current);
    publish({});
  }
}

function observe(session: Session, input: MIDIInput): Binding {
  let pending: { msb: number; at: number } | undefined;
  // Casio documents that Bank Select and Program Change are sent when selecting
  // a tone. Only accept a fresh Upper 1 (keyboard channel 1) pair on this port.
  const receive = (event: MIDIMessageEvent) => {
    if (session.binding !== binding || !isOnline(input) || !isOnline(session.output)) return;
    const data = event.data;
    if (!data) return;
    const [status, a, b] = data;
    const now = performance.now();
    if (status === 0xb0 && data.length === 3) {
      if (a === 0) pending = b < 128 ? { msb: b, at: now } : undefined;
      else if (a === 121) {
        pending = undefined;
        clearPanelEffects(session.output);
        publish({ ...state });
      } else if (a === 32 && b !== 0) pending = undefined;
      else if (capturePanelEffect(session.output, a, b)) publish({ ...state });
    } else if (status === 0xc0 && data.length === 2) {
      const bank = pending;
      pending = undefined;
      if (!bank || now - bank.at > 500 || a > 127) return;
      const prior = capturedPanelTone(session.output);
      if (prior?.msb === bank.msb && prior.program === a) return;
      const captured = { msb: bank.msb, program: a };
      if (isMidiToneEcho(session.output, captured, now)) return;
      clearPanelEffects(session.output);
      setCapturedPanelTone(session.output, captured);
      publish({ ...state, captured });
    }
  };
  const binding: Binding = {
    input, opening: true,
    dispose: () => {
      input.removeEventListener('midimessage', receive);
      void input.close().catch(() => {});
    },
    open: () => {
      input.addEventListener('midimessage', receive);
      void input.open().then(() => {
        if (session.binding !== binding) return;
        binding.opening = false;
        session.update();
      }, () => {
        if (session.binding !== binding) return;
        binding.opening = false;
        binding.failed = true;
        input.removeEventListener('midimessage', receive);
        setCapturedPanelTone(session.output);
        session.update();
      });
    },
  };
  return binding;
}

export function startPanelFollowing(access: MIDIAccess, output: MIDIOutput) {
  if (midiTone(output) !== 'panel' || !isCasioPanelPort(output)) {
    stopPanelFollowing();
    return;
  }
  if (current?.access === access && current.output === output) return;
  stopPanelFollowing();
  const update = () => {
    if (current !== session || session.suspended) return;
    if (!isOnline(output) || midiTone(output) !== 'panel') { stopPanelFollowing(); return; }
    const inputs = [...access.inputs.values()].filter(p => isOnline(p) && isCasioPanelPort(p));
    const outputs = [...access.outputs.values()].filter(p => isOnline(p) && isCasioPanelPort(p));
    // Shared Casio names are not unique identifiers. Auto-pair only a single
    // compatible pair with matching labels (or two explicit PX-S3000 names).
    const only = inputs.length === 1 && outputs.length === 1 ? inputs[0] : undefined;
    const auto = only && (only.name?.toLowerCase() === output.name?.toLowerCase() ||
      (isPxS3000Name(only.name) && isPxS3000Name(output.name))) ? only : undefined;
    const input = session.selected ? inputs.find(port => port.id === session.selected) : auto;
    if (session.binding?.input !== input) {
      detach(session);
      if (input) {
        session.binding = observe(session, input);
        session.binding.open();
      }
    }
    publish({
      input, choices: session.selected || !auto ? inputs : undefined,
      captured: capturedPanelTone(output), opening: session.binding?.opening, failed: session.binding?.failed,
    });
  };
  const wake = () => { session.suspended = false; update(); };
  const session: Session = { access, output, selected: selectedInput(output), update, wake };
  current = session;
  access.addEventListener('statechange', update);
  window.addEventListener('pagehide', suspendPanelFollowing);
  window.addEventListener('pageshow', wake);
  update();
}

export function selectPanelInput(output: MIDIOutput, input: string) {
  if (current?.output !== output) return;
  current.selected = input;
  selectedInputs.set(output, input);
  try { localStorage.setItem(selectionKey(output), input); } catch { /* session only */ }
  if (current.binding?.failed) detach(current);
  current.update();
}
