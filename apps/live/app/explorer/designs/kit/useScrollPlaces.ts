'use client';

// Where the page stood at each place (docs/specs/013-workspace/explorer-structure.md "Back"): a place opened starts at
// its top; Back and Forward land where it was left. A drawn design moves the address itself, so it keeps this too.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { takeHistoryTraversal } from '@/components/primitives/windowed-list/history-traversal';

const PLACES_KEPT = 50;
const places = new Map<string, number>();

function keep(key: string, top: number): void {
  places.delete(key);
  places.set(key, top);
  if (places.size > PLACES_KEPT) places.delete(places.keys().next().value!);
}

export function useScrollPlaces(
  key: string,
  ready: boolean,
  /** The box the list scrolls in; none is the window. */
  box?: RefObject<HTMLElement | null>,
): void {
  /** The place drawn; none until its list is ready. */
  const shown = useRef<string | null>(null);
  useEffect(() => {
    const scrolls = box ? box.current : window;
    if (!scrolls) return;
    const onScroll = () => {
      if (shown.current !== null) keep(shown.current, box?.current?.scrollTop ?? window.scrollY);
    };
    scrolls.addEventListener('scroll', onScroll, { passive: true });
    return () => scrolls.removeEventListener('scroll', onScroll);
  }, [box]);
  useLayoutEffect(() => {
    if (!ready || shown.current === key) return;
    const arriving = shown.current === null;
    shown.current = key;
    const returned = takeHistoryTraversal(`${window.location.pathname}${window.location.search}`);
    // The first place of a page that was loaded stands where the browser put it.
    if (arriving && !returned) return;
    const top = returned ? (places.get(key) ?? 0) : 0;
    if (box) box.current?.scrollTo(0, top);
    else window.scrollTo(0, top);
  }, [key, ready, box]);
}
