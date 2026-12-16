import { hasPreviewProof, readPreviewProof } from './previewProofPack';

// Reuse at most two fully idle engravers (the two most recent groups).
// Each initialize message verifies the new source and resets the worker's
// model, namespace, glyph cache and layouts. A busy or failed job must not
// be recycled: a late event from it could otherwise reach another score.
const idle = new Map<Worker, number>();
let started = false;
export function acquireEngraver(): Worker {
  const worker = idle.keys().next().value;
  started = true;
  if (!worker) return new Worker('/preview-renderer/engrave-v12.js');
  window.clearTimeout(idle.get(worker));
  idle.delete(worker);
  return worker;
}
export function parkEngraver(worker: Worker) {
  worker.onmessage = null;
  const discard = () => {
    worker.terminate();
    window.clearTimeout(idle.get(worker));
    idle.delete(worker);
  };
  if (idle.size >= 2) return discard();
  worker.onerror = worker.onmessageerror = discard;
  idle.set(worker, window.setTimeout(discard, 60000));
}

export async function warmPreview(song: string) {
  if (!hasPreviewProof(song)) return;
  // Warm only the engine. No notation is sent until verification succeeds.
  if (!started) parkEngraver(acquireEngraver());
  await Promise.all([readPreviewProof(song), import('./PreviewEngraving')]);
}
