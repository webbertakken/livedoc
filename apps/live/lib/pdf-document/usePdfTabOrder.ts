'use client';

// Tab and ⇧Tab on the pages (docs/specs/035-pdf-documents/accessibility.md "Keyboard"; keyboard-shortcuts.md
// "Selections, marks and comments"): from a mark's or a link's control, or from the pages themselves, focus goes to the
// next stop in the pages' sequence (pdf-tab-order.ts): within each page its marks and links in reading order, then its
// fields in the file's order. Past the last stop it leaves the pages for what follows them; before the first it
// returns to the pages. A field's own Tab is its own (PdfPageFields.tsx), and focus is never trapped.
import { useEffect } from 'react';
import { debugLog } from '@/lib/debug-log';
import { firstStopFrom, inReadingOrder, stopBeside, type PageStops } from './pdf-tab-order';

const STOP = '[data-pdf-mark-control], [data-pdf-link]';
const FIELD = '[data-pdf-field]:not([tabindex="-1"])';
const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]';

const boxOf = (element: HTMLElement) => element.getBoundingClientRect();

/** Each page the pages show, its stops in order. */
function pagesOf(element: HTMLElement): PageStops<HTMLElement>[] {
  return [...element.querySelectorAll<HTMLElement>('[data-pdf-page]')].map((page) => ({
    stops: inReadingOrder([...page.querySelectorAll<HTMLElement>(STOP)], boxOf),
    fields: [...page.querySelectorAll<HTMLElement>(FIELD)].sort(
      (a, b) => Number(a.dataset.pdfFieldAt) - Number(b.dataset.pdfFieldAt),
    ),
  }));
}

/** The first control a Tab reaches after the pages and everything in them; null where none follows. */
function tabbableAfter(element: HTMLElement): HTMLElement | null {
  for (const candidate of document.querySelectorAll<HTMLElement>(TABBABLE)) {
    if (candidate.tabIndex < 0 || element.contains(candidate)) continue;
    if (element.compareDocumentPosition(candidate) & Node.DOCUMENT_POSITION_FOLLOWING)
      return candidate;
  }
  return null;
}

/** The index of the first page showing in the pages' view. */
function pageInView(element: HTMLElement): number {
  const top = boxOf(element).top;
  const pages = [...element.querySelectorAll<HTMLElement>('[data-pdf-page]')];
  const at = pages.findIndex((page) => boxOf(page).bottom > top + 1);
  return Math.max(0, at);
}

/** What a Tab reached, as its fingerprint names it. */
function stopKind(element: HTMLElement, reached: HTMLElement): string {
  if (reached === element) return 'pages';
  if (reached.dataset.pdfMarkControl !== undefined) return 'mark';
  if (reached.dataset.pdfLink !== undefined) return 'link';
  if (reached.dataset.pdfField !== undefined) return 'field';
  return 'out';
}

export function usePdfTabOrder(element: HTMLElement | null): void {
  useEffect(() => {
    if (!element) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const fromPages = target === element;
      if (!fromPages && !target.matches(STOP)) return;
      const pages = pagesOf(element);
      const next = fromPages
        ? event.shiftKey
          ? null
          : firstStopFrom(pages, pageInView(element))
        : (stopBeside(pages, target, event.shiftKey) ??
          (event.shiftKey ? element : tabbableAfter(element)));
      if (!next) return;
      event.preventDefault();
      event.stopPropagation();
      next.focus();
      next.scrollIntoView?.({ block: 'nearest' });
      debugLog(`[pdf] tab-moved to=${stopKind(element, next)}`);
    };
    element.addEventListener('keydown', onKeyDown, true);
    return () => element.removeEventListener('keydown', onKeyDown, true);
  }, [element]);
}
