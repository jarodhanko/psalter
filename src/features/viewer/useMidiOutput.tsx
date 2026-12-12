import { useEffect, useRef, useState } from 'react';

export type MidiTone = '' | 'concert' | 'mellow';

// Preserve choices across songs, but never across app launches or share links.
let session: { access: MIDIAccess; output?: MIDIOutput; count?: number; tone?: MidiTone } | undefined;
const connected = (access: MIDIAccess) => [...access.outputs.values()].filter(o => o.state === 'connected');

export function useMidiOutput(stop: () => void, presentationOnly: boolean) {
  const [access, setAccess] = useState(presentationOnly ? undefined : session?.access);
  const [outputs, setOutputs] = useState(() => access ? connected(access) : []);
  const [output, setOutput] = useState(() => outputs.find(o => o === session?.output));
  const [count, setCount] = useState(session?.count ?? 1);
  const [tone, setTone] = useState<MidiTone>(output ? session?.tone ?? '' : '');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef(0);

  function select(next?: MIDIOutput) {
    stop();
    setMessage('');
    if (output !== next) {
      if (output) void output.close().catch(() => {});
      chooseTone('');
    }
    setOutput(next);
    if (session) session.output = next;
  }

  function chooseCount(value: number) {
    if (!Number.isInteger(value) || value < 1 || value > 10) return;
    setCount(value);
    if (session) session.count = value;
  }

  function chooseTone(value: MidiTone) {
    setTone(value);
    if (session) session.tone = value;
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
      session = { access: granted, count };
      setAccess(granted);
      setOutputs(ports);
      select(ports.length === 1 ? ports[0] : undefined);
    } catch {
      if (request.current === id) setMessage('MIDI connection failed. Check browser permission.');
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
        if (session) { session.output = undefined; session.tone = ''; }
        setOutput(undefined);
        setTone('');
        setMessage('MIDI disconnected. Select a keyboard again.');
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

  return { output, access, outputs, pending, message, select, connect, count, chooseCount, tone, chooseTone };
}
