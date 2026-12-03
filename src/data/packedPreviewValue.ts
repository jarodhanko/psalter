import { unzlibSync } from 'fflate';

/** Preserve the source module's synchronous data shape, including offline. */
export function unpackPreviewValue(encoded: string): unknown {
  const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(unzlibSync(bytes)));
}
