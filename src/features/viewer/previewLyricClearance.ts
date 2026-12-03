/** Only the source-qualified layout editions pay for this geometry check. */
export function clearSungInk(host: HTMLElement): boolean {
  const overlap = (a: DOMRect, b: DOMRect) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const opening=Array.from(host.querySelectorAll<SVGUseElement>('use[data-p11-opening]'));
  if(opening.length && new Set(opening.map(h=>h.ownerSVGElement)).size!==1) return false;
  for (const svg of host.querySelectorAll('svg')) {
    const words = Array.from(svg.querySelectorAll<SVGTextElement>('g[data-p9-word] text'),
      item => item.getBoundingClientRect()).sort((a,b) => a.left - b.left);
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

