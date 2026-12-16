/** Observe a single horizontal stroke without taking over native scrolling. */
export function bindScoreSwipe(host: HTMLElement, onSwipe: (direction: number) => void) {
  let gesture: { id: number; x: number; y: number; direction: number } | undefined;
  // Chrome may hit-test the root itself during snapshot capture. Accept
  // only a score target or the held panel's own bounds, never a sibling.
  const surface = document.documentElement;
  const options = { passive: true, capture: true };
  const hasSelection = () => window.getSelection()?.isCollapsed === false;
  const onScroll = () => { if (window.scrollY || !host.ariaBusy) cancel(); };
  const cancel = () => {
    gesture = undefined;
    window.removeEventListener('touchstart', cancel, true);
    window.removeEventListener('touchmove', onMove, true);
    window.removeEventListener('touchend', onEnd, true);
    window.removeEventListener('touchcancel', cancel, true);
    window.removeEventListener('scroll', onScroll);
  };
  const movement = (touch: Touch | undefined) => {
    if (!gesture || !touch || touch.identifier !== gesture.id) return cancel();
    const dx = touch.clientX - gesture.x;
    const dy = Math.abs(touch.clientY - gesture.y);
    const ax = Math.abs(dx);
    // Commit to the first meaningful direction. A vertical/diagonal start
    // cannot become navigation by curving sideways or returning to its origin.
    if (!gesture.direction && Math.max(ax, dy) >= 12) {
      if (ax <= dy * 2) return cancel();
      gesture.direction = Math.sign(dx);
    }
    // Allow a thumb's arc over a longer stroke. Its horizontal travel must
    // still dominate; vertical scrolling and reversals cancel navigation.
    if (dy > Math.max(24, ax / 2) || (gesture.direction && dx * gesture.direction < 0)) return cancel();
    return dx;
  };
  function onMove(event: TouchEvent) {
    if (event.touches.length !== 1 || event.defaultPrevented) return cancel();
    movement(event.touches[0]);
  }
  function onEnd(event: TouchEvent) {
    const dx = event.touches.length === 0 && event.changedTouches.length === 1 && !event.defaultPrevented
      ? movement(event.changedTouches[0]) : undefined;
    const direction = gesture?.direction;
    cancel();
    if (direction && dx !== undefined && Math.abs(dx) >= 64 && !hasSelection()) onSwipe(-direction);
  }
  const onPendingSurface = (target: Element, touch: Touch) => {
    // Source loading and renderer startup can both show a notice. Touches
    // pass to that notice's parent, which survives when notation mounts.
    if (host.ariaBusy && target.contains(host)) {
      const rect = host.getBoundingClientRect();
      return touch.clientX >= rect.left && touch.clientX <= rect.right && touch.clientY >= rect.top && touch.clientY <= rect.bottom;
    }
    if (!host.contains(target) || !host.hasAttribute('data-score-swipe-pending')) return false;
    return [...target.children].some(child => {
      if (!child.matches('.score-loading:not(.score-loading--overlay)')) return false;
      const b = child.getBoundingClientRect();
      return touch.clientX >= b.left && touch.clientX <= b.right && touch.clientY >= b.top && touch.clientY <= b.bottom;
    });
  };
  const onStart = (event: TouchEvent) => {
    cancel();
    const touch = event.touches[0];
    const target = event.target;
    if (event.touches.length !== 1 || !touch || event.defaultPrevented || hasSelection()
      || !(target instanceof Element)
      || (!(host.contains(target) && target.closest('.score-canvas, .lyrics-transcript')) && !onPendingSurface(target, touch))
      || target.closest('a, button, input, select, textarea, summary, [contenteditable], [role="button"]:not(.playback-selectable-head)')) return;
    gesture = { id: touch.identifier, x: touch.clientX, y: touch.clientY, direction: 0 };
    window.addEventListener('touchstart', cancel, options);
    window.addEventListener('touchmove', onMove, options);
    window.addEventListener('touchend', onEnd, options);
    window.addEventListener('touchcancel', cancel, options);
    // Neither the page turn's instant scroll to top nor the number
    // strips' own scroll events should cancel the following stroke.
    window.addEventListener('scroll', onScroll);
  };
  // Interruptions must not leave an old finger position armed for navigation.
  surface.addEventListener('touchstart', onStart, { passive: true });
  window.addEventListener('blur', cancel);
  window.addEventListener('pagehide', cancel);
  document.addEventListener('visibilitychange', cancel);
  const frame = holdScore(host);
  function dispose() {
    frame.cancel();
    cancel();
    surface.removeEventListener('touchstart', onStart);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('pagehide', cancel);
    document.removeEventListener('visibilitychange', cancel);
  }
  return { ...frame, dispose };
}

// Keep a read-only browser snapshot, not a second live renderer: old event
// handlers, playback and note-selection state unmount on the normal path.
// Repeated navigation replaces the destination without flashing the gap.
function holdScore(host: HTMLElement) {
  let pending: (() => void) | undefined;
  let finish: (() => void) | undefined;
  return {
    cancel() { pending = undefined; finish?.(); },
    turn(commit: () => void) {
      if (pending) { pending = commit; return; }
      const old = host.querySelector('.score-canvas svg');
      if (finish || !old || !document.startViewTransition || document.hidden) return commit();
      pending = commit;
      // Chrome captures only a viewport-sized portion of very long scores.
      // Keep that slice where it was when navigation scrolls back to the top.
      const root = document.documentElement.style;
      if (window.scrollY) root.setProperty('--held-score-offset', -window.scrollY + 'px');
      host.setAttribute('aria-busy', 'true');
      host.inert = true;
      const transition = document.startViewTransition(() => {
        if (finish !== done) return;
        host.inert = false;
        const update = pending;
        pending = undefined;
        update?.();
      });
      const observer = new MutationObserver(() => {
        if (old.isConnected) return;
        if (host.querySelector('[role=alert], .score-no-parts') ||
            (host.querySelector('.score-canvas svg') && !host.querySelector('.score-canvas:empty, .score-canvas[aria-busy=true], .score-loading'))) done();
      });
      function done() {
        if (finish !== done) return;
        finish = undefined;
        observer.disconnect();
        transition.skipTransition();
        host.inert = false;
        root.removeProperty('--held-score-offset');
        host.removeAttribute('aria-busy');
      }
      finish = done;
      observer.observe(host, { childList: true, subtree: true, attributeFilter: ['aria-busy'] });
      // Hidden tabs and unsupported snapshots use the ordinary navigation.
      void transition.ready.catch(() => {});
      void transition.finished.then(done, done);
    },
  };
}
