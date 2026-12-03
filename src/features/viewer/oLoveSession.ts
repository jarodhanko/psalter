import type { OLoveSession } from './oLoveInteriorReflow';

export function newOLoveSession(): OLoveSession { return {}; }
export function releaseOLoveFrame(owner: OLoveSession) { delete owner.lease; }
export function disposeOLoveSession(owner: OLoveSession) { releaseOLoveFrame(owner); delete owner.graph; delete owner.failure; }
export function clearOLoveReflow(host: HTMLElement | null) { host?.removeAttribute('data-o-love-interior-reflow'); }
