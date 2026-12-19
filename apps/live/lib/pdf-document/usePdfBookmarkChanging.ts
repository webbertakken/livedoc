'use client';

// What the Bookmarks tab changes bookmarks with (docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks"),
// for a session that may change the document in Editing: where the view is (its page, the page's title, its top in
// page points, and its zoom), the text selected, and Insert > Bookmark, which shows the Outline panel and asks it to
// add one. What it says is said politely.
import { useCallback, useMemo, useState } from 'react';
import {
  PDF_BOOKMARK_ZOOM_RANGE,
  type PageInfo,
  type PageTurns,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import type { PdfBookmarkChanging } from '@/components/pdf-document/PdfBookmarksList';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { pointOnPage } from './pdf-link';
import { INSERT_BOOKMARK } from './pdf-menus';
import type { PdfPlace } from './pdf-page-layout';
import type { PdfUndo } from './pdf-undo';
import { PdfView, type PdfZoom } from './pdf-view';
import type { PdfBookmarkSpot } from './usePdfBookmarkEditing';

/** The open file as changing bookmarks needs it. */
export type PdfBookmarksLive = {
  readonly engine: Pick<PdfEngine, 'pageMatrix'>;
  readonly pages: readonly PageInfo[];
  readonly undo: Pick<PdfUndo, 'step'> | null;
};

export function usePdfBookmarkChanging({
  live,
  view,
  offered,
  selectedText,
  revealOutline,
}: {
  live: PdfBookmarksLive | null;
  view: {
    readonly placeInView: () => PdfPlace | null;
    readonly turns: PageTurns;
    readonly zoom: PdfZoom;
  };
  offered: boolean;
  selectedText: () => string;
  revealOutline: () => void;
}): { changing: PdfBookmarkChanging | null; said: string; actions: OfficeActions } {
  const [addAsked, setAddAsked] = useState(0);
  const [said, setSaid] = useState('');
  const { placeInView, turns, zoom } = view;

  const spotInView = useCallback(async (): Promise<PdfBookmarkSpot | null> => {
    const place = placeInView();
    const page = place && live?.pages[place.index];
    if (!live || !place || !page) return null;
    const pageTitle = `Page ${page.label ?? String(place.index + 1)}`;
    const [least, most] = PDF_BOOKMARK_ZOOM_RANGE;
    const zoomed = typeof zoom === 'number' ? Math.min(most, Math.max(least, zoom)) : null;
    const matrix = await live.engine.pageMatrix(place.index, turns);
    const at = matrix ? pointOnPage(matrix, PdfView.sizeTurned(page, turns), place) : null;
    return { page: page.name, pageTitle, top: at ? at[1] : null, zoom: zoomed };
  }, [live, placeInView, turns, zoom]);

  const changing = useMemo(
    () =>
      offered && live
        ? { undo: live.undo, spotInView, selectedText, addAsked, onSaid: setSaid }
        : null,
    [offered, live, spotInView, selectedText, addAsked],
  );

  const actions: OfficeActions = useMemo(
    () =>
      changing
        ? {
            [INSERT_BOOKMARK]: {
              run: () => {
                revealOutline();
                setAddAsked((asked) => asked + 1);
              },
            },
          }
        : {},
    [changing, revealOutline],
  );

  return { changing, said, actions };
}
