'use client';

// One highlight that glides from the element it marked to the element it marks now: transform and size only, so it
// costs no layout of the rows it passes. It appears in place the first time, and under reduced motion every time.
import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Attach `glide` to an absolutely placed element inside `host`; `target` is the selector of the marked element.
 * `key` is what the mark depends on: which element, and anything that moves it.
 */
export function useGlide(host: RefObject<HTMLElement | null>, target: string, key: unknown) {
  const glide = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const mark = glide.current;
    const box = host.current;
    if (!mark || !box) return;
    const place = () => {
      const to = box.querySelector<HTMLElement>(target);
      if (!to) {
        mark.style.opacity = '0';
        mark.dataset.placed = '';
        return;
      }
      // A mark with nowhere to glide from appears where it belongs.
      if (!mark.dataset.placed) mark.style.transition = 'none';
      const from = box.getBoundingClientRect();
      const at = to.getBoundingClientRect();
      mark.style.width = `${at.width}px`;
      mark.style.height = `${at.height}px`;
      mark.style.transform = `translate(${at.left - from.left + box.scrollLeft}px, ${at.top - from.top + box.scrollTop}px)`;
      mark.style.opacity = '1';
      if (!mark.dataset.placed) {
        void mark.offsetWidth;
        mark.style.transition = '';
        mark.dataset.placed = 'true';
      }
    };
    place();
    const resized = new ResizeObserver(place);
    resized.observe(box);
    return () => resized.disconnect();
  }, [host, target, key]);
  return glide;
}
