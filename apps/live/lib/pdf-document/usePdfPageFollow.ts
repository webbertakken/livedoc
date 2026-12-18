'use client';

// The page the view keeps, by its name (docs/specs/035-pdf-documents/organising-pages.md "Together";
// live-editing-and-storage.md "Undo"): as the pages are put in another order, by anyone, the view stays where it was
// reading, on the page it was showing, wherever that page went. A page followed (the first of the pages someone moved
// here, or where a step undone or redone was made) is brought into view where it stands, and its top kept in view as
// the pages arrive in their new order.
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { PageInfo, PageName } from '@livedoc/pdf-documents';
import type { PdfPlace } from './pdf-page-layout';
import type { PdfUndo } from './pdf-undo';
import type { PdfSpot } from './usePdfView';

export type PdfFollowedView = {
  /** The page in view, by its index. */
  readonly page: number;
  readonly showPage: (index: number) => void;
  readonly goToPage: (index: number, at?: PdfSpot) => void;
  readonly placeInView: () => PdfPlace | null;
};

const TOP: PdfSpot = { across: 0, down: 0 };

export function usePdfPageFollow({
  undo,
  pages,
  view,
}: {
  undo: Pick<PdfUndo, 'onReturn'> | null;
  pages: readonly Pick<PageInfo, 'name'>[] | null;
  view: PdfFollowedView;
}): (name: PageName) => void {
  const { page, showPage, goToPage, placeInView } = view;
  // The page kept by name and place, the pages it was read from, and where on it the view stands: the top of a page
  // followed, else read from the view as the pages change.
  const shown = useRef<{
    pages: typeof pages;
    name: PageName | null;
    index: number;
    spot: PdfSpot | null;
  } | null>(null);

  // Before paint, so the view never shows another page at the old place. Only a change of the pages moves the view.
  useLayoutEffect(() => {
    const before = shown.current;
    if (!pages || !before?.name || before.pages === pages) return;
    const at = pages.findIndex(({ name }) => name === before.name);
    if (at < 0 || at === before.index) return;
    const place = placeInView();
    goToPage(at, before.spot ?? (place ? { across: place.across, down: place.down } : TOP));
  }, [pages, goToPage, placeInView]);
  useEffect(() => {
    shown.current = { pages, name: pages?.[page]?.name ?? null, index: page, spot: null };
  }, [pages, page]);

  const follow = useCallback(
    (name: PageName) => {
      const at = (pages ?? []).findIndex((each) => each.name === name);
      if (at < 0) return;
      shown.current = { pages, name, index: at, spot: TOP };
      showPage(at);
    },
    [pages, showPage],
  );

  useEffect(() => undo?.onReturn((place) => follow(place.page)), [undo, follow]);
  return follow;
}
