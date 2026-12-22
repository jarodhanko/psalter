import { useLayoutEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';

export type DrawerSection = 'library' | 'settings';

/** The same surface docks on desktop and becomes a modal on narrow screens. */
export function ViewerDrawer({ open, docked, wideReader, focusRequest, section, onSection, onClose, opener, restorePosition, playbackTargetRef, children }: {
  playbackTargetRef?: (element: HTMLDivElement | null) => void;
  open: boolean; docked: boolean; wideReader?: boolean; focusRequest: number; section: DrawerSection; onSection: (section: DrawerSection) => void; onClose: () => void;
  opener: RefObject<HTMLElement | null>; restorePosition: RefObject<boolean>; children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const focusAfterClose = useRef<HTMLElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    if (!open) {
      // Run after React removes background inertness, not in effect cleanup.
      if (focusAfterClose.current?.isConnected) {
        if (docked) panel.current?.querySelector<HTMLElement>('[data-drawer-heading]')?.focus({ preventScroll: true });
        else focusAfterClose.current.focus({ preventScroll: true });
      }
      focusAfterClose.current = null;
      return;
    }
    const body = document.body;
    const scroll = { top: window.scrollY, left: window.scrollX };
    const previous = { position: body.style.position, top: body.style.top, left: body.style.left,
      width: body.style.width, overflow: body.style.overflow };
    // Freeze the measured page width before removing its scrollbar. Otherwise
    // opening the menu can reflow notation (and invalidate its active mapping).
    const width = body.getBoundingClientRect().width || document.documentElement.clientWidth;
    Object.assign(body.style, { position: 'fixed', top: `${-scroll.top}px`, left: `${-scroll.left}px`, width: `${width}px`, overflow: 'hidden' });
    const focusable = () => [...(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]') ?? [])]
      .filter(element => {
        if (element.closest('[hidden]')) return false;
        for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
          if (ancestor.tagName === 'DETAILS' && !ancestor.hasAttribute('open') && element.closest('summary')?.parentElement !== ancestor) return false;
        }
        return true;
      });
    const focusInside = () => panel.current?.querySelector<HTMLElement>('[data-drawer-heading]')?.focus({ preventScroll: true });
    focusInside();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); close.current(); }
      if (event.key !== 'Tab') return;
      const items = focusable();
      const first = items[0];
      const last = items.at(-1);
      if (!first) { event.preventDefault(); focusInside(); return; }
      const index = items.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && index <= 0) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (index === -1 || document.activeElement === last)) { event.preventDefault(); first.focus(); }
    };
    const keepFocus = (event: FocusEvent) => { if (!panel.current?.contains(event.target as Node)) focusInside(); };
    document.addEventListener('keydown', keyboard);
    document.addEventListener('focusin', keepFocus);
    return () => {
      document.removeEventListener('keydown', keyboard);
      document.removeEventListener('focusin', keepFocus);
      Object.assign(body.style, previous);
      if (restorePosition.current) {
        window.scrollTo({ ...scroll, behavior: 'auto' });
        focusAfterClose.current = opener.current;
      }
    };
  }, [open, docked, opener, restorePosition]);
  const handledFocusRequest = useRef(focusRequest);
  useLayoutEffect(() => {
    if (open || (docked && focusRequest !== handledFocusRequest.current)) {
      panel.current?.querySelector<HTMLElement>('[data-drawer-heading]')?.focus({ preventScroll: true });
    }
    handledFocusRequest.current = focusRequest;
    if (open || docked) {
      const content = panel.current?.querySelector('.viewer-drawer-content');
      if (content) content.scrollTop = 0;
    }
  }, [open, docked, focusRequest, section]);
  return <div className="viewer-drawer-backdrop" hidden={!open && !docked} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={panel} className="viewer-drawer" role={docked ? 'complementary' : 'dialog'} aria-modal={docked ? undefined : true} aria-label="Library and score settings">
      <nav id="viewer-menu-tabs" className="viewer-drawer-tabs" aria-label="Menu sections">
        {(wideReader ? ['library'] as const : ['library', 'settings'] as const).map(value => <button type="button" key={value} aria-current={wideReader || value === section ? 'page' : undefined} onClick={() => { onSection(value); if (wideReader) panel.current?.querySelector<HTMLElement>('[data-drawer-heading]')?.focus({ preventScroll: true }); }}>{value === 'library' ? 'Library' : 'Score settings'}</button>)}
      </nav>
      <div className="viewer-drawer-header">
        <h2 data-drawer-heading tabIndex={-1}>{wideReader || section === 'library' ? 'Books & my library' : 'Score settings'}</h2>
        <div className="drawer-playback" ref={playbackTargetRef} />
        {!docked && <button className="viewer-drawer-close" type="button" aria-label="Close menu" onClick={onClose}>×</button>}
      </div>
      <div className="viewer-drawer-content">
        {!docked && section === 'settings' && <p className="viewer-control-hint">On the score, the bookmark saves a favorite. The gear opens score and playback settings.</p>}
        {children}
      </div>
    </div>
  </div>;
}
