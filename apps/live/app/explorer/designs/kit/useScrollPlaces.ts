'use client';

// Where the page stood at each place (docs/specs/013-workspace/explorer-structure.md "Back"): a place opened starts at
// its top; Back and Forward land where it was left. A drawn design moves the address itself, so it keeps this too.
import { useEffect, useLayoutEffect, useRef } from 'react';

const PLACES_KEPT = 50;
const places = new Map<string, number>();
let returning = false;

function keep(key: string, top: number): void {
  places.delete(key);
  places.set(key, top);
  if (places.size > PLACES_KEPT) places.delete(places.keys().next().value!);
}

export function useScrollPlaces(key: string, ready: boolean): void {
  const shown = useRef(key);
  useEffect(() => {
    const onPop = () => {
      returning = true;
    };
    const onScroll = () => keep(shown.current, window.scrollY);
    window.addEventListener('popstate', onPop);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);
  useLayoutEffect(() => {
    if (!ready || shown.current === key) return;
    shown.current = key;
    window.scrollTo(0, returning ? (places.get(key) ?? 0) : 0);
    returning = false;
  }, [key, ready]);
}
