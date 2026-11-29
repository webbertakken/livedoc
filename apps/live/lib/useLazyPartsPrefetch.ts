'use client';

// When the parts a surface loads on first use are fetched (docs/specs/034-text-documents/performance.md "Loaded on
// first use"): one after another while the browser is idle once the surface is ready, and every one still missing at
// once when a pointer passes over, or focus enters, the menu bar or a toolbar, where the next press would open one.
import { useEffect, type RefObject } from 'react';
import { prefetchParts, prefetchPartsWhenIdle } from './lazy-part-registry';

const WARM = '[role="menubar"], [role="toolbar"]';

export function useLazyPartsPrefetch(ready: boolean, root: RefObject<HTMLElement | null>): void {
  useEffect(() => (ready ? prefetchPartsWhenIdle() : undefined), [ready]);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const warm = (event: Event) => {
      if (!(event.target instanceof Element) || !event.target.closest(WARM)) return;
      element.removeEventListener('pointerover', warm);
      element.removeEventListener('focusin', warm);
      void prefetchParts();
    };
    element.addEventListener('pointerover', warm);
    element.addEventListener('focusin', warm);
    return () => {
      element.removeEventListener('pointerover', warm);
      element.removeEventListener('focusin', warm);
    };
  }, [root]);
}
