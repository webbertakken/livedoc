'use client';

// Format > Align objects, Distribute, Match size and Centre on page on what the Object tool selects (docs/specs/035-pdf-documents/
// objects.md "Arranging": Align, Distribute, Match size): each object's place moved or sized by its box as it stands,
// several to the box around theirs, one to its page's box; distributing three or more, matching two or more to the
// key object. Each is one step of undo, dimmed where nothing would change. Only in Editing, with the tool in hand.
import { useMemo, useSyncExternalStore } from 'react';
import {
  ObjectAlign,
  type AlignWay,
  type CentreWay,
  type DistributeWay,
  type MatchWay,
  type ObjectPlace,
  type PageObject,
} from '@livedoc/pdf-documents';
import type { OfficeAction, OfficeActions } from '@/lib/office/office-catalogue';
import { PdfObjectSelection } from './pdf-object-selection';
import { objectKey, type PdfObjectEdits } from './usePdfObjectEdits';
import type { PdfObjectPage } from './usePdfObjectPage';
import type { ObjectArrangeChange } from './usePdfObjectWrites';

/** Format > Align objects' items, by the way each aligns. */
export const ALIGN_ITEMS: Readonly<Record<string, AlignWay>> = {
  'align-objects-left': 'left',
  'align-objects-centre': 'centre',
  'align-objects-right': 'right',
  'align-objects-top': 'top',
  'align-objects-middle': 'middle',
  'align-objects-bottom': 'bottom',
};

/** Format > Distribute's items, by the way each spaces. */
export const DISTRIBUTE_ITEMS: Readonly<Record<string, DistributeWay>> = {
  'distribute-horizontally': 'horizontally',
  'distribute-vertically': 'vertically',
};

/** Format > Match size's items, by what each matches. */
export const MATCH_ITEMS: Readonly<Record<string, MatchWay>> = {
  'match-size-width': 'width',
  'match-size-height': 'height',
  'match-size-both': 'both',
};

/** Format > Centre on page's items, by the way each centres. */
export const CENTRE_ITEMS: Readonly<Record<string, CentreWay>> = {
  'centre-on-page-across': 'across',
  'centre-on-page-up': 'up',
  'centre-on-page-both': 'both',
};

export function usePdfObjectAlign(
  edits: Pick<PdfObjectEdits, 'selection' | 'places' | 'placeEach'>,
  read: PdfObjectPage | null,
): OfficeActions {
  const { selection, places, placeEach } = edits;
  const chosen = useSyncExternalStore(selection.subscribe, selection.get, () => null);

  return useMemo((): OfficeActions => {
    if (!chosen || !read || read.page !== chosen.page) return {};
    const { page, box } = read;
    const picked = PdfObjectSelection.all(chosen);
    const placed = picked.map((object) => ({
      bounds: object.bounds,
      place: places.get(objectKey(page, object.name)),
    }));
    /** An item that gives each object the place `next` says, where it says one. */
    const action = (next: readonly (ObjectPlace | null)[] | null, change: ObjectArrangeChange) => {
      const given = picked.flatMap((object: PageObject, at) => {
        const place = next?.[at];
        return place ? [{ object, place }] : [];
      });
      return {
        run: () => {
          if (given.length > 0) placeEach(page, given, change);
        },
        disabled: given.length === 0,
      };
    };
    const items = <Way>(
      ways: Readonly<Record<string, Way>>,
      placesFor: (way: Way) => readonly (ObjectPlace | null)[] | null,
      change: ObjectArrangeChange,
    ): [string, OfficeAction][] =>
      Object.entries(ways).map(([item, way]) => [item, action(placesFor(way), change)]);
    return Object.fromEntries([
      ...items(ALIGN_ITEMS, (way) => (box ? ObjectAlign.align(placed, way, box) : null), 'aligned'),
      ...items(DISTRIBUTE_ITEMS, (way) => ObjectAlign.distribute(placed, way), 'distributed'),
      ...items(MATCH_ITEMS, (way) => ObjectAlign.match(placed, 0, way), 'matched'),
      ...items(
        CENTRE_ITEMS,
        (way) => (box ? ObjectAlign.centre(placed, way, box) : null),
        'centred',
      ),
    ]);
  }, [chosen, read, places, placeEach]);
}
