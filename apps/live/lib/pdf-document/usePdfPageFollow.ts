'use client';

// The page the view keeps, by its name (docs/specs/035-pdf-documents/organising-pages.md "Together";
// live-editing-and-storage.md "Undo"): as the pages are put in another order, by anyone, the view stays where it was
// reading, on the page it was showing, wherever that page went. A page followed (the first of the pages someone moved
// here, or where a step undone or redone was made) is brought into view where it stands, and its top kept in view as
// the pages arrive in their new order; a page followed that is not shown yet (a delete undone) once it is.
// A page deleted while it is shown moves the view to the page that followed it, or the last, and `onGone` hears of it
// unless this person's own step took it (organising-pages.md "Together": "Ada deleted this page.").
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { PageInfo, PageName } from '@livedoc/pdf-documents';
import type { PdfPlace } from './pdf-page-layout';
import type { PdfUndoPlace } from './pdf-undo';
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
  deleted,
  onGone,
}: {
  // Hears where a step taken back or made again was made.
  undo: { onReturn: (listener: (place: PdfUndoPlace) => void) => () => void } | null;
  pages: readonly Pick<PageInfo, 'name'>[] | null;
  view: PdfFollowedView;
  /** Whether a page is deleted: a page no longer shown for another reason (a stored file replaced) moves nothing. */
  deleted?: (name: PageName) => boolean;
  /** Hears of the page shown deleted by someone else. */
  onGone?: (name: PageName) => void;
}): (name: PageName) => void {
  const { page, showPage, goToPage, placeInView } = view;
  // The page kept by name and place, the pages it was read from, and where on it the view stands: the top of a page
  // followed, else read from the view as the pages change.
  const shown = useRef<{
    pages: typeof pages;
    name: PageName | null;
    index: number;
    spot: PdfSpot | null;
    // Followed by this person's own step: its page going is theirs.
    own?: true;
  } | null>(null);
  // A page followed before it is shown, brought into view once it is.
  const pending = useRef<PageName | null>(null);

  // Before paint, so the view never shows another page at the old place. Only a change of the pages moves the view.
  useLayoutEffect(() => {
    const before = shown.current;
    if (!pages || !before?.name || before.pages === pages) return;
    const waiting = pending.current;
    pending.current = null;
    const back = waiting ? pages.findIndex(({ name }) => name === waiting) : -1;
    if (waiting && back >= 0) {
      shown.current = { pages, name: waiting, index: back, spot: TOP, own: true };
      goToPage(back, TOP);
      return;
    }
    const at = pages.findIndex(({ name }) => name === before.name);
    if (at < 0 && pages.length > 0 && deleted?.(before.name)) {
      goToPage(Math.min(before.index, pages.length - 1), TOP);
      if (!before.own) onGone?.(before.name);
      return;
    }
    if (at < 0 || at === before.index) return;
    const place = placeInView();
    goToPage(at, before.spot ?? (place ? { across: place.across, down: place.down } : TOP));
  }, [pages, goToPage, placeInView, deleted, onGone]);
  useEffect(() => {
    shown.current = { pages, name: pages?.[page]?.name ?? null, index: page, spot: null };
  }, [pages, page]);

  const follow = useCallback(
    (name: PageName) => {
      const at = (pages ?? []).findIndex((each) => each.name === name);
      if (at < 0) {
        pending.current = name;
        return;
      }
      pending.current = null;
      shown.current = { pages, name, index: at, spot: TOP, own: true };
      showPage(at);
    },
    [pages, showPage],
  );

  useEffect(() => undo?.onReturn((place) => follow(place.page)), [undo, follow]);
  return follow;
}
