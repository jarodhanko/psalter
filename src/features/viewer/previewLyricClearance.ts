/** Use measured ink only for simple, single-run text. The browser's SVG text
 * frame includes full font ascent/descent and can overlap the next stanza
 * even when their actual glyphs have room. Unsupported cases keep the frame. */
function measuredWordBounds(text: SVGTextElement, context: CanvasRenderingContext2D): DOMRect {
  const frame = text.getBoundingClientRect();
  const matrix = text.getScreenCTM();
  const css = getComputedStyle(text);
  if (!matrix || matrix.a <= 0 || matrix.d <= 0 || matrix.b || matrix.c || text.children.length ||
      text.x.baseVal.numberOfItems !== 1 || text.y.baseVal.numberOfItems !== 1 ||
      text.dx.baseVal.numberOfItems || text.dy.baseVal.numberOfItems || text.rotate.baseVal.numberOfItems ||
      text.hasAttribute('textLength') || css.direction !== 'ltr' || css.textAnchor !== 'start' ||
      css.letterSpacing !== 'normal' || !['0px', 'normal'].includes(css.wordSpacing) ||
      css.dominantBaseline !== 'auto' && css.dominantBaseline !== 'alphabetic' ||
      !text.textContent?.trim()) return frame;
  context.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
  const metrics = context.measureText(text.textContent);
  const point = new DOMPoint(text.x.baseVal.getItem(0).value, text.y.baseVal.getItem(0).value).matrixTransform(matrix);
  const left = point.x - metrics.actualBoundingBoxLeft * matrix.a - .15;
  const right = point.x + metrics.actualBoundingBoxRight * matrix.a + .15;
  const top = point.y - metrics.actualBoundingBoxAscent * matrix.d - .15;
  const bottom = point.y + metrics.actualBoundingBoxDescent * matrix.d + .15;
  return [left, right, top, bottom].every(Number.isFinite) && right > left && bottom > top
    ? new DOMRect(left, top, right - left, bottom - top) : frame;
}

/** Only the source-qualified layout editions pay for this geometry check. */
export function clearSungInk(host: HTMLElement, useWordInk = false): boolean {
  const context = useWordInk ? document.createElement('canvas').getContext('2d') : null;

  const overlap = (a: DOMRect, b: DOMRect) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const opening=Array.from(host.querySelectorAll<SVGUseElement>('use[data-p11-opening]'));
  if(opening.length && new Set(opening.map(h=>h.ownerSVGElement)).size!==1) return false;
  for (const svg of host.querySelectorAll('svg')) {
    const words = Array.from(svg.querySelectorAll<SVGTextElement>('g[data-p9-word] text'),
      item => context ? measuredWordBounds(item, context) : item.getBoundingClientRect()).sort((a,b) => a.left - b.left);
    const obstacles = Array.from(svg.querySelectorAll<SVGGraphicsElement>('use[data-p5-head]:not([data-shared-head]), path:not(defs path)'))
      .filter(item => item.tagName === 'use' || /^M[-\d. ]+c[-\d. ]+\s+v[-\d.]+c/.test(item.getAttribute('d') || '') || item.getAttribute('stroke-dasharray')==='5,5')
      .map(item => item.getBoundingClientRect()).sort((a,b) => a.left - b.left);
    for(const token of svg.querySelectorAll<SVGGElement>('g[data-p11-response]')){
      const anchor=token.dataset.p9Anchor,voice=token.dataset.p9Word?.split('/')[0];
      const head=svg.querySelector<SVGUseElement>('use[data-event-voice="'+voice+'"][data-event-offset="'+anchor+'"]');
      if(!head)return false;
      const word=token.getBoundingClientRect(),note=head.getBoundingClientRect();
      if(token.dataset.p11Response==='-1'?word.bottom>=note.top:word.top<=note.bottom)return false;
    }
    for (const [i,word] of words.entries()) {
      if (!(word.width > 0 && word.height > 0)) return false;
      for (let j=i+1; j<words.length && words[j].left<word.right; j++) if(overlap(word,words[j])) return false;
      for (const mark of obstacles) {
        if(mark.left>=word.right) break;
        if(overlap(word,mark)) return false;
      }
    }
  }
  return true;
}


/** Verify actual interword space on the browser's serif metrics, not the
 * engraver's estimated glyph widths. Scope this to proof-marked editions. */
export function hasSungWordClearance(host: HTMLElement, minimum: number): boolean {
  type Word = { index: number; bounds: DOMRect; joinsNext: boolean };
  let checked = false;
  for (const svg of host.querySelectorAll('svg')) {
    const viewport = svg.getBoundingClientRect();
    const lines = new Map<string, Word[]>();
    for (const token of svg.querySelectorAll<SVGGElement>('g[data-p9-word]')) {
      const match = token.dataset.p9Word?.match(/^(\d+)\/(\d+)\/(\d+)$/);
      const bounds = token.getBoundingClientRect();
      if (!match || !(bounds.width > 0 && bounds.height > 0) ||
          bounds.left < viewport.left - 1 || bounds.right > viewport.right + 1) return false;
      const row = match[1] + '/' + match[3];
      const words = lines.get(row) ?? [];
      words.push({ index: Number(match[2]), bounds, joinsNext: token.dataset.p9Join === '1' });
      lines.set(row, words);
    }
    for (const words of lines.values()) {
      words.sort((a, b) => a.index - b.index);
      for (let i = 1; i < words.length; i++) {
        const previous = words[i - 1];
        if (previous.joinsNext) continue; // An intentionally hyphenated syllable is not a word break.
        checked = true;
        if (words[i].bounds.left - previous.bounds.right < minimum) return false;
      }
    }
  }
  return checked;
}
