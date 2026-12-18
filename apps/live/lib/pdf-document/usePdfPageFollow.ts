'use client';

// The page the view keeps, by its name (docs/specs/035-pdf-documents/organising-pages.md "Together";
// live-editing-and-storage.md "Undo"): as the pages are put in another order, by anyone, the view stays on the page it
// was showing, wherever it went. A page followed (the first of the pages someone moved here, or where a step undone or
// redone was made) is shown where it stands now, and kept as the pages arrive in their new order.
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { PageInfo, PageName } from '@livedoc/pdf-documents';
import type { PdfUndo } from './pdf-undo';

export function usePdfPageFollow({
  undo,
  pages,
  page,
  showPage,
}: {
  undo: Pick<PdfUndo, 'onReturn'> | null;
  pages: readonly Pick<PageInfo, 'name'>[] | null;
  /** The page in view, by its index. */
  page: number;
  showPage: (index: number) => void;
}): (name: PageName) => void {
  // The page in view by name and place, and the pages it was read from.
  const shown = useRef<{ pages: typeof pages; name: PageName | null; index: number } | null>(null);

  // Before paint, so the view never shows another page at the old place. Only a change of the pages moves the view.
  useLayoutEffect(() => {
    const before = shown.current;
    if (!pages || !before?.name || before.pages === pages) return;
    const at = pages.findIndex(({ name }) => name === before.name);
    // A page still where it was is left as it is shown: the view is not taken to its top.
    if (at >= 0 && at !== before.index) showPage(at);
  }, [pages, showPage]);
  useEffect(() => {
    shown.current = { pages, name: pages?.[page]?.name ?? null, index: page };
  }, [pages, page]);

  const follow = useCallback(
    (name: PageName) => {
      const at = (pages ?? []).findIndex((each) => each.name === name);
      if (at < 0) return;
      shown.current = { pages, name, index: at };
      showPage(at);
    },
    [pages, showPage],
  );

  useEffect(() => undo?.onReturn((place) => follow(place.page)), [undo, follow]);
  return follow;
}
