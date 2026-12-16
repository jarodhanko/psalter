import { cloneElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import { BookmarkIcon } from './BookmarkIcon';

// One vector shape keeps both directions independent of platform arrow glyphs.
export function NavigationArrow({ direction }: { direction: 'previous' | 'next' }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M5 12h14m-6-6 6 6-6 6" transform={direction === 'previous' ? 'rotate(180 12 12)' : undefined} />
  </svg>;
}

export interface NumberFavorite {
  filled: boolean;
  description: string;
}

interface NumberNavigationProps {
  favorites?: ReadonlyMap<number, NumberFavorite>;
  bookName: string;
  first: number;
  last: number;
  selected: number;
  entries?: readonly { label: string; restricted: boolean }[];
  unavailable?: { previous?: number; next?: number };
  placement: 'top' | 'bottom';
  linkedTrack?: RefObject<HTMLDivElement | null>;
  onSelect: (number: number) => void;
}

export function NumberNavigation({ bookName, first, last, selected, entries, unavailable, placement, linkedTrack, favorites, onSelect }: NumberNavigationProps) {
  const current = unavailable ? undefined : selected;
  const previous = unavailable ? unavailable.previous : selected > first ? selected - 1 : undefined;
  const next = unavailable ? unavailable.next : selected < last ? selected + 1 : undefined;
  const label = (number: number) => entries?.[number - first]?.label ?? number;
  const item = entries ? 'setting' : 'number';
  const [target, setTarget] = useState(selected);
  const canGo = target !== current;
  const [focusedNumber, setFocusedNumber] = useState(selected);
  const trackRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { setTarget(selected); setFocusedNumber(selected); }, [selected, current]);
  useEffect(() => {
    const track = trackRef.current;
    const active = activeRef.current;
    if (!track || !active) return;
    const centerSelected = () => {
      const offset = linkedTrack ? track.scrollLeft + active.getBoundingClientRect().left - track.getBoundingClientRect().left
        : active.offsetLeft - track.offsetLeft;
      track.scrollLeft = offset - (track.clientWidth - active.clientWidth) / 2;
    };
    centerSelected();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(centerSelected);
    observer.observe(track);
    return () => observer.disconnect();
  }, [selected, first, last, linkedTrack]);

  const ownScroll = () => { if (linkedTrack) linkedTrack.current = trackRef.current; };
  const mirrorScroll = () => {
    const track = trackRef.current;
    if (!track || !linkedTrack || linkedTrack.current !== track) return;
    const otherPlacement = placement === 'top' ? 'bottom' : 'top';
    const other = track.closest('.app-shell')?.querySelector<HTMLElement>(`.number-navigation--${otherPlacement} .number-carousel`);
    const range = track.scrollWidth - track.clientWidth;
    if (!other || range <= 0) return;
    const offset = track.scrollLeft / range * (other.scrollWidth - other.clientWidth);
    if (Math.abs(other.scrollLeft - offset) > 1) other.scrollLeft = offset;
  };

  const jumpId = `number-scrubber-${placement}`;
  const moveFocus = useCallback((event: KeyboardEvent<HTMLButtonElement>, number: number) => {
    const next = event.key === 'ArrowRight' ? Math.min(last, number + 1)
      : event.key === 'ArrowLeft' ? Math.max(first, number - 1)
      : event.key === 'Home' ? first
      : event.key === 'End' ? last : undefined;
    if (next === undefined) return;
    event.preventDefault();
    trackRef.current?.querySelector<HTMLButtonElement>(`button[data-number="${next}"]`)?.focus();
  }, [first, last]);

  // Keep both strips stable during search, settings changes
  // and every tick of the jump slider. Delegate selection to the track
  // so it always uses the current history and songbook callback.
  const baseButtons = useMemo(() => Array.from({ length: last - first + 1 }, (_, index) => {
    const number = first + index;
    const entry = entries?.[index];
    const favorite = favorites?.get(number);
    const descriptionId = favorite ? `favorite-${placement}-${number}` : undefined;
    return <button key={number} type="button" data-number={number}
      tabIndex={-1} aria-label={`${bookName} ${entry?.label ?? number}${entry?.restricted ? ' (rights restricted)' : ''}`}
      data-restricted={entry?.restricted || undefined} aria-describedby={descriptionId} title={entry?.restricted ? 'Rights restricted: open notice' : favorite?.description}
      onFocus={() => setFocusedNumber(number)} onKeyDown={event => moveFocus(event, number)}>
      {entry?.label ?? number}{favorite && <><BookmarkIcon filled={favorite.filled} compact /><span className="visually-hidden" id={descriptionId}>{favorite.description}</span></>}
    </button>;
  }), [bookName, entries, favorites, first, last, moveFocus, placement]);

  // Keep the other 449 button elements identical, not just their DOM nodes.
  // Selection and keyboard focus can move separately on either strip.
  const buttons = useMemo(() => {
    const items = baseButtons.slice();
    const chosen = selected - first, focused = focusedNumber - first;
    if (items[chosen]) items[chosen] = cloneElement(items[chosen], {
      ref: activeRef,
      tabIndex: chosen === focused ? 0 : -1,
      'aria-current': current === selected ? 'page' : undefined,
    });
    if (focused !== chosen && items[focused]) items[focused] = cloneElement(items[focused], { tabIndex: 0 });
    return items;
  }, [baseButtons, current, first, focusedNumber, selected]);

  return (
    <nav className={`number-navigation number-navigation--${placement}`} aria-label={`${bookName} ${item} navigation ${placement === 'top' ? 'above' : 'below'} the music`}>
      <div className="number-navigation__row">
        {placement === 'bottom' && !linkedTrack && <button className="number-step" type="button" aria-label={`Previous ${bookName} ${item} below the music`} disabled={previous === undefined} onClick={() => previous !== undefined && onSelect(previous)}>← <span>Previous</span></button>}
        <div className="number-carousel" ref={trackRef} onPointerDown={ownScroll} onWheel={ownScroll} onKeyDownCapture={ownScroll} onScroll={linkedTrack ? mirrorScroll : undefined}
          onClick={event => {
            const button = (event.target as Element).closest<HTMLButtonElement>('button[data-number]');
            if (!button) return;
            const number = Number(button.dataset.number);
            if (number !== current) onSelect(number);
          }} role="group" aria-label={`Swipe or scroll through ${bookName} ${item}s`}>
          {buttons}
        </div>
        {placement === 'bottom' && !linkedTrack && <button className="number-step" type="button" aria-label={`Next ${bookName} ${item} below the music`} disabled={next === undefined} onClick={() => next !== undefined && onSelect(next)}><span>Next</span> →</button>}
      </div>
      {placement === 'bottom' && <div className="number-navigation__jump">
        <label htmlFor={jumpId}>Jump farther</label>
        <input id={jumpId} type="range" min={first} max={last} value={target} aria-valuetext={`${bookName} ${label(target)}`} onChange={(event) => setTarget(Number(event.target.value))} onKeyDown={(event) => { if (event.key === 'Enter' && canGo) onSelect(target); }} />
        <button type="button" disabled={!canGo} onClick={() => onSelect(target)}>Go to {label(target)}</button>
        {linkedTrack && <>
          <button className="compact-icon-button number-step" type="button" aria-label={`Previous ${bookName} ${item} below the music`} disabled={previous === undefined} onClick={() => previous !== undefined && onSelect(previous)}><NavigationArrow direction="previous" /></button>
          <button className="compact-icon-button number-step" type="button" aria-label={`Next ${bookName} ${item} below the music`} disabled={next === undefined} onClick={() => next !== undefined && onSelect(next)}><NavigationArrow direction="next" /></button>
        </>}
      </div>}
    </nav>
  );
}
