import { fitOpeningSystems } from './previewOpeningFit';
import { clearSungInk, hasSungWordClearance } from './previewLyricClearance';
import { prepareQualifiedProjection } from './previewQualification';

let printSequence = 0;
const PAPER_STAFF_WIDTH = 720;

function engrave(source: string, edition: Awaited<ReturnType<typeof prepareQualifiedProjection>>['edition'],
    musicOnly: boolean, singleSyllableHyphen: boolean, signal: AbortSignal): Promise<{ svg: string; fontFace: string }> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker('/preview-renderer/engrave-v12.js');
    const fail = () => finish(new Error('Experimental print engraving was not available.'));
    const timeout = setTimeout(fail, 3500);
    const finish = (error?: Error, result?: {svg: string; fontFace: string}) => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', fail);
      worker.terminate();
      if (error) reject(error); else resolve(result!);
    };
    signal.addEventListener('abort', fail, { once: true });
    worker.onerror = fail;
    worker.onmessageerror = fail;
    worker.onmessage = ({data}) => {
      if (data.failed) fail();
      else if (data.ready) worker.postMessage({ width: PAPER_STAFF_WIDTH, scale: 0.8, id: 1 });
      else if (data.id === 1 && typeof data.svg === 'string' && typeof data.fontFace === 'string') finish(undefined, data);
      else fail();
    };
    worker.postMessage({ source, edition, printed: false, musicOnly, singleSyllableHyphen, namespace: 'paper' + ++printSequence + 'x' });
  });
}

/** Use the exact selected print ABC, never the (potentially different) on-screen verses.
 * Do not replace Standard output until every group has passed its source and ink checks. */
export async function prepareExperimentalPrint(host: HTMLElement, settings: {
  songId: string; abc: string; printSources: readonly string[]; stanzasPerGroup: number;
  engravingTranspose: number; partMask: number; learnerAccidentals: boolean; musicOnly: boolean;
}, signal: AbortSignal) {
  const { songId, abc, printSources, stanzasPerGroup, engravingTranspose, partMask, learnerAccidentals, musicOnly } = settings;
  const projections = await Promise.all(printSources.map((_, index) =>
    prepareQualifiedProjection(songId, abc, printSources, index, stanzasPerGroup, engravingTranspose, partMask, learnerAccidentals, musicOnly, 'print')));
  signal.throwIfAborted();
  const stage = document.createElement('div');
  stage.style.cssText = 'position:absolute;left:-100000px;visibility:hidden;width:' + PAPER_STAFF_WIDTH + 'px';
  stage.className = 'experimental-print-staging';
  stage.setAttribute('aria-hidden', 'true');
  const face = document.createElement('style');
  stage.append(face);
  document.body.append(stage);
  try {
    for (const { display, edition, checkOpening, singleSyllableHyphen } of projections) {
      const result = await engrave(display, edition, musicOnly, singleSyllableHyphen, signal);
      if (!face.textContent) {
        face.textContent = result.fontFace;
        if (!(await document.fonts.load('16px music')).length) throw new Error('The print music font is unavailable.');
      }
      signal.throwIfAborted();
      const group = document.createElement('div');
      group.className = 'print-score-group';
      group.innerHTML = result.svg;
      stage.append(group);
      if (checkOpening && (!fitOpeningSystems(group) || edition[3]?.guardInk && !clearSungInk(group))) {
        throw new Error('Experimental print lyrics did not fit.');
      }
      if (edition[3]?.minWordGap && !hasSungWordClearance(group, edition[3].minWordGap)) {
        throw new Error('Experimental print words would be too close together.');
      }
      const systems = [...group.children];
      if (!systems.length || !systems.every((svg): svg is SVGSVGElement => svg instanceof SVGSVGElement)) {
        throw new Error('Missing printable music systems.');
      }
      for (const svg of systems) {
        const {x, y, width, height} = svg.viewBox.baseVal;
        const bounds = svg.getBBox();
        if (![x,y,width,height,bounds.x,bounds.y,bounds.width,bounds.height].every(Number.isFinite) ||
          width <= 0 || height <= 0 || bounds.width <= 0 || bounds.height <= 0 ||
          bounds.x < x - 1 || bounds.x + bounds.width > x + width + 1) {
          throw new Error('The engraved system would clip on paper.');
        }
        const top = Math.min(y, bounds.y - 2);
        const bottom = Math.max(y + height, bounds.y + bounds.height + 2);
        svg.setAttribute('viewBox', [x, top, width, bottom - top].join(' '));
        svg.setAttribute('preserveAspectRatio', 'xMinYMin meet');
        svg.removeAttribute('height');
        svg.style.removeProperty('height');
        for (const element of svg.querySelectorAll('[data-p5-head]')) {
          for (const name of ['role', 'tabindex', 'aria-pressed']) element.removeAttribute(name);
        }
        const wrapper = document.createElement('div');
        wrapper.className = 'print-score-system';
        svg.replaceWith(wrapper);
        wrapper.append(svg);
      }
    }
    signal.throwIfAborted();
    if (window.matchMedia('print').matches) return;
    host.replaceChildren(...stage.childNodes);
    host.dataset.printRenderer = 'abc2svg';
  } finally {
    stage.remove();
  }
}
