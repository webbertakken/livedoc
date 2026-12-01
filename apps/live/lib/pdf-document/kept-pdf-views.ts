// The views PDF tabs were left on (docs/specs/035-pdf-documents/reading-surface.md "The view is the person's"): each
// tab's page display, zoom, turn and the place at the view's top left, kept in memory for the page's life so a tab
// shown again opens where it was; the last PDF_KEPT_VIEWS_MAX tabs, the oldest let go first. Never stored.
import { debugLog } from '@/lib/debug-log';
import type { PdfPlace } from './pdf-page-layout';
import type { PdfView } from './pdf-view';

/** How many PDF tabs' views are kept at once (default): a view is a few numbers, so this bounds a long session. */
export const PDF_KEPT_VIEWS_MAX = 50;

/** A tab's view as it was left: the row shown where one row shows, and the place at the view's top left. */
export type KeptPdfView = {
  readonly view: PdfView;
  readonly shownRow: number;
  readonly place: PdfPlace;
};

const kept = new Map<string, KeptPdfView>();

export const KeptPdfViews = {
  /** The view a tab was left on, or none. */
  of: (tabId: string): KeptPdfView | undefined => kept.get(tabId),
  /** Keeps a tab's view as the newest, letting go of the oldest past the most. */
  keep: (tabId: string, view: KeptPdfView): void => {
    kept.delete(tabId);
    kept.set(tabId, view);
    while (kept.size > PDF_KEPT_VIEWS_MAX) kept.delete(kept.keys().next().value!);
    debugLog(`[pdf] view-kept page=${view.place.index + 1} zoom=${view.view.zoom}`);
  },
  /** Lets go of every kept view (tests). */
  clear: (): void => kept.clear(),
} as const;
