'use client';

// Which of a list's items lie within a margin of a scroller's view (docs/specs/035-pdf-documents/reading-surface.md
// "The pages", "Thumbnails"): pages and thumbnails are drawn near view and let go far from it. Each item is watched by
// its index; the scroller is read as the hook mounts. The list never renders again as its items come and go: each
// item asks after its own index (`useWithinHas`), so a scroll renders only the items that cross the margin
// (performance.md "Measured again": a thousand pages compared on every crossing was most of scrolling's garbage).
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';

// An item is drawn once it is within one view of view, and keeps its picture until it is three away
// (reading-surface.md "The pages": memory is bounded). Safe ranges: 50% to 200%, and 200% to 600%.
export const NEAR_MARGIN = '100% 0px';
export const HELD_MARGIN = '300% 0px';

/** The items within the margin now, each told when it comes or goes. */
export type WithinStore = {
  has: (index: number) => boolean;
  /** Tells `listener` each time the item at `index` comes within the margin or leaves it. */
  subscribe: (index: number, listener: () => void) => () => void;
};

export type Within = {
  store: WithinStore;
  /** Hands an item's element to the watch, or (null) takes it away. */
  watch: (index: number, element: HTMLElement | null) => void;
};

/** A store of the indices within, telling each index's listeners of its own changes alone. */
export function withinStore(): WithinStore & { set: (index: number, inside: boolean) => void } {
  const inside = new Set<number>();
  const listeners = new Map<number, Set<() => void>>();
  return {
    has: (index) => inside.has(index),
    subscribe: (index, listener) => {
      const own = listeners.get(index) ?? new Set();
      own.add(listener);
      listeners.set(index, own);
      return () => {
        own.delete(listener);
        if (own.size === 0) listeners.delete(index);
      };
    },
    set: (index, now) => {
      if (inside.has(index) === now) return;
      if (now) inside.add(index);
      else inside.delete(index);
      for (const listener of listeners.get(index) ?? []) listener();
    },
  };
}

/** `margin`: the observer's root margin (`100% 0px` is a view's height above and below). */
export function useWithin(scroller: RefObject<HTMLElement | null>, margin: string): Within {
  const [store] = useState(withinStore);
  const observer = useRef<IntersectionObserver | null>(null);
  const elements = useRef(new Map<number, HTMLElement>());
  const indices = useRef(new Map<Element, number>());
  useEffect(() => {
    const made = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const index = indices.current.get(entry.target);
          if (index !== undefined) store.set(index, entry.isIntersecting);
        }
      },
      { root: scroller.current, rootMargin: margin },
    );
    observer.current = made;
    for (const element of elements.current.values()) made.observe(element);
    return () => made.disconnect();
  }, [scroller, margin, store]);
  const watch = useCallback((index: number, element: HTMLElement | null) => {
    const before = elements.current.get(index);
    if (before === element) return;
    if (before) {
      observer.current?.unobserve(before);
      indices.current.delete(before);
    }
    if (element) {
      elements.current.set(index, element);
      indices.current.set(element, index);
      observer.current?.observe(element);
    } else elements.current.delete(index);
  }, []);
  return { store, watch };
}

/** Whether the item at `index` is within the store's margin, rendering again only as that changes. */
export function useWithinHas(store: WithinStore, index: number): boolean {
  const subscribe = useCallback(
    (listener: () => void) => store.subscribe(index, listener),
    [store, index],
  );
  const read = () => store.has(index);
  return useSyncExternalStore(subscribe, read, read);
}
