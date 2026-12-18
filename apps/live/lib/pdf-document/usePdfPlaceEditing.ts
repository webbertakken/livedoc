'use client';

// Changing the named places in Editing (docs/specs/035-pdf-documents/objects.md "Named places"): Add place puts one
// at the view's top left, named "Place <n>"; a rename is trimmed and refused where empty, too long or another place's
// already, checked against the places as they stand when it is applied; a delete asks nothing. Each is one step of
// undo, shown for everyone at once. Only an Editor reaches Editing, and only a session that may change the document
// (`offered`) is handed these.
import { useMemo } from 'react';
import type * as Y from 'yjs';
import {
  NamedPlace,
  PdfChange,
  PdfChangeset,
  PlaceId,
  type PageName,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

/** Where Add place puts a place: its page, and its point in page space (null for the page's top). */
export type PdfPlaceSpot = {
  readonly page: PageName;
  readonly at: readonly [number, number] | null;
};

/** What the places are written to. */
export type PdfPlacesLive = {
  readonly binding: { readonly doc: Y.Doc };
  readonly undo: Pick<PdfUndo, 'step'> | null;
};

export type PdfPlaceEditing = {
  /** Adds a place at the view's top left; answers its id, null where none could be added. */
  readonly add: () => Promise<PlaceId | null>;
  /** Renames a place; answers what to say under the field where refused, else null. */
  readonly rename: (id: PlaceId, typed: string) => string | null;
  readonly remove: (id: PlaceId) => void;
};

export function usePdfPlaceEditing(
  live: PdfPlacesLive | null,
  // The places as listed now: a rename is checked against them.
  listed: readonly NamedPlace[],
  offered: boolean,
  // Where the view's top left is, as a page and a point on it; null with no page laid out.
  spotInView: () => Promise<PdfPlaceSpot | null>,
): PdfPlaceEditing | null {
  return useMemo(() => {
    if (!offered || !live) return null;
    const write = (page: PageName, change: PdfChange): boolean => {
      const apply = () => {
        const result = PdfChangeset.apply(live.binding.doc, [change], PDF_LOCAL_ORIGIN);
        return result.ok ? null : result.refusal;
      };
      const refusal = live.undo ? live.undo.step({ page }, apply) : apply();
      if (refusal) debugLog(`[pdf] place-change-failed reason=${refusal}`);
      return refusal === null;
    };
    const pageOf = (id: PlaceId): PageName | null => NamedPlace.find(listed, id)?.page ?? null;
    return {
      add: async () => {
        const spot = await spotInView();
        if (!spot) return null;
        const id = PlaceId.fresh();
        const entry = { name: NamedPlace.freshName(listed), page: spot.page, at: spot.at };
        if (!write(spot.page, PdfChange.addPlace(id, entry))) return null;
        track('Pdf', 'Added', 'Place');
        debugLog('[pdf] place-changed change=added');
        return id;
      },
      rename: (id, typed) => {
        const page = pageOf(id);
        const named = NamedPlace.named(typed, listed, id);
        if (!named.ok) {
          debugLog(`[pdf] place-refused reason=${named.reason}`);
          return NamedPlace.problem(named.reason);
        }
        if (!page || NamedPlace.find(listed, id)?.name === named.name) return null;
        if (write(page, PdfChange.renamePlace(id, named.name))) {
          track('Pdf', 'Changed', 'Place.Renamed');
          debugLog('[pdf] place-changed change=renamed');
        }
        return null;
      },
      remove: (id) => {
        const page = pageOf(id);
        if (!page || !write(page, PdfChange.removePlace(id))) return;
        track('Pdf', 'Deleted', 'Place');
        debugLog('[pdf] place-changed change=deleted');
      },
    };
  }, [offered, live, listed, spotInView]);
}
