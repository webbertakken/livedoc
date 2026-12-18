'use client';

// The named places as the surface holds them (docs/specs/035-pdf-documents/objects.md "Named places"): listed for the
// Places tab, the link editor and following a link; changed in Editing, a new one at the view's top left.
import { useCallback } from 'react';
import type * as Y from 'yjs';
import type { PageInfo, PageTurns, PdfEngine } from '@livedoc/pdf-documents';
import type { PdfPlace } from './pdf-page-layout';
import { pointOnPage } from './pdf-link';
import { PdfView } from './pdf-view';
import { usePdfPlaceEditing, type PdfPlaceEditing, type PdfPlaceSpot } from './usePdfPlaceEditing';
import { usePdfPlaces, type PdfPlaces } from './usePdfPlaces';
import type { PdfUndo } from './pdf-undo';

/** The open file as the places need it. */
export type PdfNamedPlacesLive = {
  readonly engine: Pick<PdfEngine, 'places' | 'pageMatrix'>;
  readonly drawer: unknown;
  readonly binding: { readonly doc: Y.Doc };
  readonly pages: readonly PageInfo[];
  readonly undo: Pick<PdfUndo, 'step'> | null;
};

export function usePdfNamedPlaces(
  live: PdfNamedPlacesLive | null,
  view: { readonly placeInView: () => PdfPlace | null; readonly turns: PageTurns },
  // In Editing, for a session that may change the document.
  offered: boolean,
): { places: PdfPlaces; editing: PdfPlaceEditing | null } {
  const places = usePdfPlaces(
    live?.engine ?? null,
    live?.drawer ?? null,
    live?.binding.doc ?? null,
    live?.pages ?? null,
  );
  const { placeInView, turns } = view;
  const spotInView = useCallback(async (): Promise<PdfPlaceSpot | null> => {
    const place = placeInView();
    const page = place && live?.pages[place.index];
    if (!live || !place || !page) return null;
    const matrix = await live.engine.pageMatrix(place.index, turns);
    if (!matrix) return { page: page.name, at: null };
    return { page: page.name, at: pointOnPage(matrix, PdfView.sizeTurned(page, turns), place) };
  }, [live, placeInView, turns]);
  const editing = usePdfPlaceEditing(live, places.listed, offered, spotInView);
  return { places, editing };
}
