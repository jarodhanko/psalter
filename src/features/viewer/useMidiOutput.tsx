import { useEffect, useRef, useState } from 'react';
import { rememberMidiOutput, selectedMidiOutput } from './midiSelection';

// Preserve local choices across songs; a shared count only overrides the linked setting.
let session: { access: MIDIAccess } | undefined;
let sessionCount = 1;
const connected = (access: MIDIAccess) => [...access.outputs.values()].filter(o => o.state === 'connected');

export function useMidiOutput(stop: () => void, presentationOnly: boolean, sharedCount?: number) {
  const [access, setAccess] = useState(presentationOnly ? undefined : session?.access);
  const [outputs, setOutputs] = useState(() => access ? connected(access) : []);
  const [output, setOutput] = useState(() => outputs.find(o => o === selectedMidiOutput()));
  const [count, setCount] = useState(presentationOnly ? 1 : sharedCount ?? sessionCount);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef(0);

  function select(next?: MIDIOutput) {
    stop();
    setMessage('');
    if (output && output !== next) void output.close().catch(() => {});
    setOutput(next);
    rememberMidiOutput(next);
  }

  function chooseCount(value: number) {
    if (!Number.isInteger(value) || value < 1 || value > 10) return;
    setCount(value);
    sessionCount = value;
  }

  async function connect() {
    stop();
    const id = ++request.current;
    setPending(true);
    setMessage('');
    try {
      const granted = await navigator.requestMIDIAccess({ sysex: false });
      if (request.current !== id) return;
      const ports = connected(granted);
      session = { access: granted };
      setAccess(granted);
      setOutputs(ports);
      select(ports.length === 1 ? ports[0] : undefined);
    } catch {
      if (request.current === id) setMessage('Check MIDI permission in your browser.');
    } finally {
      if (request.current === id) setPending(false);
    }
  }

  useEffect(() => () => { request.current++; }, []);
  useEffect(() => {
    if (!access) return;
    const refresh = () => {
      const ports = connected(access);
      setOutputs(ports);
      if (output && !ports.includes(output)) {
        stop();
        rememberMidiOutput();
        setOutput(undefined);
        setMessage('MIDI disconnected. Choose a keyboard.');
      }
    };
    access.addEventListener('statechange', refresh);
    refresh();
    return () => access.removeEventListener('statechange', refresh);
  }, [access, output, stop]);

  useEffect(() => {
    if (!output) return;
    const hide = () => { if (document.hidden) stop(); };
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('pagehide', stop);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [output, stop]);

  return { output, access, outputs, pending, message, select, connect, count, chooseCount };
}
