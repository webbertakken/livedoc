// @vitest-environment jsdom
// reading-surface.md "The pages": pages and thumbnails are drawn near view and let go far from it. performance.md
// "Measured again": an item asks after its own index, so a scroll renders only the items that cross the margin, never
// the whole list.
import { act, render, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWithin, useWithinHas, withinStore } from './useWithin';

type Seen = (entries: { target: Element; isIntersecting: boolean }[]) => void;

const observers: { seen: Seen; observed: Set<Element>; margin: string | undefined }[] = [];

class FakeObserver {
  observed = new Set<Element>();
  constructor(seen: Seen, options: IntersectionObserverInit) {
    observers.push({ seen, observed: this.observed, margin: options.rootMargin });
  }
  observe(element: Element) {
    this.observed.add(element);
  }
  unobserve(element: Element) {
    this.observed.delete(element);
  }
  disconnect() {
    this.observed.clear();
  }
}

vi.stubGlobal('IntersectionObserver', FakeObserver);

afterEach(() => {
  observers.length = 0;
});

describe('withinStore', () => {
  it('tells only the listeners of the index that came or went, and only on a change', () => {
    const store = withinStore();
    const [one, two] = [vi.fn(), vi.fn()];
    const stop = store.subscribe(1, one);
    store.subscribe(2, two);
    store.set(1, true);
    store.set(1, true);
    expect(store.has(1)).toBe(true);
    expect(one).toHaveBeenCalledTimes(1);
    expect(two).not.toHaveBeenCalled();
    stop();
    store.set(1, false);
    expect(store.has(1)).toBe(false);
    expect(one).toHaveBeenCalledTimes(1);
  });
});

describe('useWithin', () => {
  it('watches each item, and an item renders again only as its own index comes and goes', () => {
    const scroller = { current: document.createElement('div') };
    const within = renderHook(() => useWithin(scroller, '100% 0px')).result.current;
    const renders = vi.fn();
    function Item({ index }: { index: number }) {
      const near = useWithinHas(within.store, index);
      renders(index, near);
      return null;
    }
    render(
      <>
        <Item index={0} />
        <Item index={1} />
      </>,
    );
    const [first, second, third] = [0, 1, 2].map(() => document.createElement('div'));
    within.watch(0, first!);
    within.watch(1, second!);
    within.watch(1, second!);
    const [observer] = observers;
    expect(observer!.margin).toBe('100% 0px');
    expect([...observer!.observed]).toEqual([first, second]);
    renders.mockClear();

    act(() => observer!.seen([{ target: second!, isIntersecting: true }]));
    expect(renders.mock.calls).toEqual([[1, true]]);

    // An element taken away or replaced is no longer watched; one not watched says nothing.
    within.watch(1, third!);
    within.watch(0, null);
    expect([...observer!.observed]).toEqual([third]);
    renders.mockClear();
    act(() => observer!.seen([{ target: first!, isIntersecting: true }]));
    expect(renders).not.toHaveBeenCalled();
  });
});
