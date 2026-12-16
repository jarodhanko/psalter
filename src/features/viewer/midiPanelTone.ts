import { capturedCasioTone, isCasioPanelPort, isCasioToneEcho, isPxS3000Name, midiProfile, midiTone, setCapturedCasioTone } from './midiTones';

import { capturePanelEffect, clearPanelEffects, panelEffectCopyEnabled } from './midiPanelEffects';

// A single foreground reader can select one MIDI output. The listener lives
// across Settings close/open and song navigation; an active Casio tone follow or effect copy opens an input.
type Snapshot = { capturedTone?: boolean; selected?: string; input?: MIDIInput; choices?: MIDIInput[]; effectChannel?: number; opening?: boolean; failed?: boolean };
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
  access: MIDIAccess; output: MIDIOutput; selected: string; effectChannel: number; profile: string; tone: string; binding?: Binding;
  update: () => void; wake: () => void; suspended?: boolean;
};
let current: Session | undefined;
const effectChannels = new WeakMap<MIDIOutput, Map<string, number>>();
const effectInputs = new WeakMap<MIDIOutput, Map<string, string>>();
const casioInputKey = (output: MIDIOutput) => 'psalter.midi.panelInput.' + output.id;
function savedInput(output: MIDIOutput, profile: string) {
  const selected = effectInputs.get(output)?.get(profile);
  if (selected !== undefined) return selected;
  try { return profile === 'px-s3000' ? localStorage.getItem(casioInputKey(output)) ?? '' : ''; }
  catch { return ''; }
}
function remember<T>(map: WeakMap<MIDIOutput, Map<string, T>>, session: Session, value: T) {
  const entries = map.get(session.output) ?? new Map<string, T>();
  entries.set(session.profile, value);
  map.set(session.output, entries);
}

function detach(session: Session) {
  const previous = session.binding;
  session.binding = undefined;
  clearPanelEffects(session.output);
  setCapturedCasioTone(session.output);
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
  let pendingBank: { msb: number; at: number } | undefined;
  const receive = (event: MIDIMessageEvent) => {
    if (session.binding !== binding || !isOnline(input) || !isOnline(session.output)) return;
    const data = event.data;
    if (!data) return;
    const [status, cc, value] = data;
    if ((status & 0x0f) !== session.effectChannel) return;
    const casio = session.profile === 'px-s3000';
    if ((status & 0xf0) === 0xb0 && data.length === 3) {
      if (casio && cc === 0) pendingBank = value < 128 ? { msb: value, at: performance.now() } : undefined;
      else if (casio && cc === 32 && value !== 0) pendingBank = undefined;
      if (cc === 121) {
        pendingBank = undefined;
        clearPanelEffects(session.output);
        publish({ ...state });
      } else if (capturePanelEffect(session.output, cc, value)) publish({ ...state });
    } else if ((status & 0xf0) === 0xc0 && data.length === 2 && cc < 128) {
      if (casio) {
        const bank = pendingBank, now = performance.now();
        pendingBank = undefined;
        if (!bank || now - bank.at > 500) return;
        const captured = { msb: bank.msb, program: cc };
        const previous = capturedCasioTone(session.output);
        if (isCasioToneEcho(session.output, captured, now) ||
          (previous?.msb === captured.msb && previous.program === captured.program)) return;
        setCapturedCasioTone(session.output, captured);
      }
      // A newly selected program may load its own effects.
      clearPanelEffects(session.output);
      publish({ ...state, capturedTone: !!capturedCasioTone(session.output) });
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
        session.update();
      });
    },
  };
  return binding;
}

export function startPanelFollowing(access: MIDIAccess, output: MIDIOutput) {
  const tone = midiTone(output);
  const profile = midiProfile(output);
  if (profile !== 'px-s3000' && !panelEffectCopyEnabled(output)) {
    stopPanelFollowing();
    return;
  }
  if (current?.access === access && current.output === output && current.profile === profile && current.tone === tone) return;
  stopPanelFollowing();
  const update = () => {
    if (current !== session || session.suspended) return;
    if (!isOnline(output)) { stopPanelFollowing(); return; }
    const inputs = [...access.inputs.values()].filter(p => isOnline(p));
    const outputs = [...access.outputs.values()].filter(p => isOnline(p));
    const label = (p: MIDIPort) => (p.name ?? '').trim().toLowerCase();
    const maker = (p: MIDIPort) => (p.manufacturer ?? '').trim().toLowerCase();
    const matching = (p: MIDIPort) => !!label(output) && label(p) === label(output) &&
      (!maker(p) || !maker(output) || maker(p) === maker(output));
    const matchingInputs = inputs.filter(matching);
    const named = matchingInputs.length === 1 && outputs.filter(matching).length === 1 ? matchingInputs[0] : undefined;
    const soleCasio = isCasioPanelPort(output) && inputs.length === 1 && outputs.length === 1 &&
      isPxS3000Name(inputs[0].name) && isPxS3000Name(output.name) ? inputs[0] : undefined;
    const auto = named ?? soleCasio;
    const input = session.selected ? inputs.find(port => port.id === session.selected) : auto;
    if (session.binding?.input !== input) {
      detach(session);
      if (input) {
        session.binding = observe(session, input);
        session.binding.open();
      }
    }
    publish({
      capturedTone: !!capturedCasioTone(output), selected: session.selected, input, choices: inputs, effectChannel: session.effectChannel,
      opening: session.binding?.opening, failed: session.binding?.failed,
    });
  };
  const wake = () => { session.suspended = false; update(); };
  const session: Session = {
    access, output, selected: savedInput(output, profile),
    effectChannel: effectChannels.get(output)?.get(profile) ?? 0,
    profile, tone, update, wake,
  };
  current = session;
  access.addEventListener('statechange', update);
  window.addEventListener('pagehide', suspendPanelFollowing);
  window.addEventListener('pageshow', wake);
  update();
}

export function selectPanelInput(output: MIDIOutput, input: string) {
  if (current?.output !== output) return;
  current.selected = input;
  remember(effectInputs, current, input);
  if (current.profile === 'px-s3000') {
    try { localStorage.setItem(casioInputKey(output), input); } catch { /* Session only. */ }
  }
  if (current.binding?.failed) detach(current);
  current.update();
}

export function selectPanelEffectChannel(output: MIDIOutput, channel: number) {
  if (current?.output !== output || !Number.isInteger(channel) || channel < 0 || channel > 15) return;
  current.effectChannel = channel;
  remember(effectChannels, current, channel);
  detach(current);
  current.update();
}
