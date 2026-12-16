/** 16-bit PCM, using the same sample quantization as ABCJS 6.7's
 * WAV download. Losslessly collapse duplicate left/right channels. Keep one
 * immutable verse per song. Repeats are Blob parts, not JS copies of PCM. */
export function pianoVerse(buffer: AudioBuffer | undefined, count: number, limitMs?: number) {
  if (!buffer || buffer.numberOfChannels !== 2 || !buffer.length) throw Error('Missing piano audio.');
  const { sampleRate, length } = buffer;
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
  let stride = 2;
  for (let i = 0; i < length; i++) {
    if (left[i] !== right[i]) { stride = 4; break; }
  }
  const bytes = new DataView(new ArrayBuffer(length * stride));
  const sample = (n: number) => Math.min(1, Math.max(-1, n)) * (n < -.5 ? 32768 : 32767);
  for (let i = 0; i < length; i++) {
    bytes.setInt16(i * stride, sample(left[i]), true);
    if (stride === 4) bytes.setInt16(i * stride + 2, sample(right[i]), true);
  }
  // Only start a verse before the cap. Use media frames, not wall clock:
  // pausing, rendering, or delayed event delivery don't consume a stanza.
  const repeats = limitMs === undefined ? count : Math.min(count, Math.ceil(limitMs * sampleRate / (length * 1000)));
  return { pcm: new Blob([bytes]), sampleRate, stride, frames: length * repeats, repeats };
}

export type Verse = ReturnType<typeof pianoVerse>;

export function continuousWave(verses: Verse[]) {
  const { sampleRate, stride } = verses[0];
  const bytes = verses.reduce((n, v) => n + v.frames * stride, 0);
  if (bytes > 0xffff_ffff - 36 || verses.some(v => v.sampleRate !== sampleRate || v.stride !== stride)) throw Error('Invalid piano recording.');
  const head = new DataView(new ArrayBuffer(44));
  head.setUint32(0, 0x52494646); // RIFF
  head.setUint32(4, bytes + 36, true);
  head.setUint32(8, 0x57415645); // WAVE
  head.setUint32(12, 0x666d7420); // fmt
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true);
  head.setUint16(22, stride / 2, true);
  head.setUint32(24, sampleRate, true);
  head.setUint32(28, sampleRate * stride, true);
  head.setUint16(32, stride, true);
  head.setUint16(34, 16, true);
  head.setUint32(36, 0x64617461); // data
  head.setUint32(40, bytes, true);
  return new Blob([head, ...verses.flatMap(v => Array<Blob>(v.repeats).fill(v.pcm))], { type: 'audio/wav' });
}

// Keep native playback independent of main-thread blob reads during a
// lock. Limit each recording; never encode a whole book as one URL.
export const waveBudget = 36 * 1024 * 1024; // 6.5 minutes at 48 kHz mono.
export function inlineWave(wave: Blob, signal: AbortSignal): Promise<string | undefined> {
  if (signal.aborted || wave.size > waveBudget + 44) return Promise.resolve(undefined);
  return new Promise(resolve => {
    const reader = new FileReader();
    const cancel = () => reader.abort();
    reader.onloadend = () => {
      signal.removeEventListener('abort', cancel);
      resolve(typeof reader.result === 'string' ? reader.result : undefined);
    };
    signal.addEventListener('abort', cancel, { once: true });
    reader.readAsDataURL(wave);
  });
}
