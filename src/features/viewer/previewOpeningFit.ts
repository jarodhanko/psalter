/** Inspect the actual music already inserted for a layout-sensitive edition.
 * Preserve the score scale when allowing for edge ink. An over-wide system or
 * an opening with fewer than two horizontal note positions stays on Standard. */
export function fitOpeningSystems(host: HTMLElement): boolean {
  const systems = Array.from(host.querySelectorAll<SVGSVGElement>('svg'));
  if (!systems.length) return false;
  for (const [index, svg] of systems.entries()) {
    const box = svg.viewBox.baseVal;
    const ink = svg.getBBox();
    if (!(box.width > 0 && box.height > 0 && ink.width > 0)) return false;
    const right = ink.x + ink.width;
    if (ink.width > box.width + 1) return false;
    const left = Math.min(ink.x, Math.max(0, right - box.width));
    // SVG text bounding boxes contain the entire music font's ascenders even
    // for a small rest. Use the real head outlines and the lyric text for the
    // vertical limits; a scalable brace does not define the lyric baseline.
    const frame = svg.getBoundingClientRect();
    if (!(frame.height > 0)) return false;
    let top = frame.top, bottom = frame.bottom;
    const positions = new Set<number>();
    for (const item of svg.querySelectorAll('use[data-p5-head]:not([data-shared-head]), text.f0')) {
      const bounds = item.getBoundingClientRect();
      top = Math.min(top, bounds.top);
      bottom = Math.max(bottom, bounds.bottom);
      if (index === 0 && item.hasAttribute('data-p5-head')) positions.add(Math.round(bounds.left / 4));
    }
    if (index === 0 && positions.size < 2) return false;
    const unit = box.height / frame.height;
    const y = Math.floor((top - frame.top) * unit);
    const extra = Math.ceil((bottom - frame.bottom) * unit) - y;
    if (extra > 12) return false;
    if (Math.abs(left) > 0.5 || extra) {
      const height = box.height + extra;
      svg.setAttribute('viewBox', [left, y, box.width, height].join(' '));
      svg.setAttribute('height', height + 'px');
    }
  }
  return true;
}
