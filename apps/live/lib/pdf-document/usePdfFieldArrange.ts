'use client';

// Arranging the fields built here selected (docs/specs/035-pdf-documents/building-fields.md "Arranging fields":
// Aligning, Centring on the page, The align keys): Format > Align objects, Distribute, Match size and Centre on page
// reach them while building, each one step of undo, dimmed where nothing would change; L, R, T and B align, ⇧H and ⇧V
// centre on the page, shadowing the single-key tools while fields are selected. A locked field stays where it stands.
import { useMemo, type KeyboardEvent } from 'react';
import {
  BuiltFieldArrange,
  type BuiltField,
  type BuiltFieldId,
  type ObjectBounds,
} from '@livedoc/pdf-documents';
import type { OfficeAction, OfficeActions } from '@/lib/office/office-catalogue';
import { ALIGN_ITEMS, CENTRE_ITEMS, DISTRIBUTE_ITEMS, MATCH_ITEMS } from './usePdfObjectAlign';

/** How fields were arranged, as the log and telemetry name it. */
export type PdfFieldArranged = 'aligned' | 'distributed' | 'matched' | 'centred';

/** A field given a new rectangle, in page space. */
export type PdfFieldPlacement = { readonly id: BuiltFieldId; readonly rect: ObjectBounds };

/** The align keys while building (keyboard-shortcuts.md "Building fields"), by the item each runs. */
const ARRANGE_KEYS: Readonly<Record<string, string>> = {
  l: 'align-objects-left',
  r: 'align-objects-right',
  t: 'align-objects-top',
  b: 'align-objects-bottom',
  H: 'centre-on-page-across',
  V: 'centre-on-page-up',
};

/** Whether a key was pressed in a side panel: never the fields'. */
const inPanel = (event: KeyboardEvent<HTMLElement>): boolean =>
  event.target instanceof Element && event.target.closest('aside[data-region]') !== null;

export function usePdfFieldArrange({
  picked,
  built,
  pageBox,
  place,
}: {
  // The fields selected while building, the key field first; empty while not building.
  picked: readonly BuiltFieldId[];
  built: ReadonlyMap<BuiltFieldId, BuiltField>;
  // The selected fields' page's box in page space, as it is drawn; null until drawn.
  pageBox: ObjectBounds | null;
  place: (placements: readonly PdfFieldPlacement[], how: PdfFieldArranged) => void;
}): { actions: OfficeActions; onKey: (event: KeyboardEvent<HTMLElement>) => boolean } {
  const actions = useMemo((): OfficeActions => {
    const fields = picked.flatMap((id) => {
      const field = built.get(id);
      return field ? [{ id, field }] : [];
    });
    if (fields.length === 0) return {};
    const rects = fields.map(({ field }) => field.rect);
    /** An item giving each field the rectangle `next` says, a locked one left. */
    const action = (
      next: readonly (ObjectBounds | null)[] | null,
      how: PdfFieldArranged,
    ): OfficeAction => {
      const placements = fields.flatMap(({ id, field }, at) => {
        const rect = next?.[at];
        return rect && field.locked !== true ? [{ id, rect }] : [];
      });
      return {
        run: () => {
          if (placements.length > 0) place(placements, how);
        },
        disabled: placements.length === 0,
      };
    };
    const items = <Way>(
      ways: Readonly<Record<string, Way>>,
      rectsFor: (way: Way) => readonly (ObjectBounds | null)[] | null,
      how: PdfFieldArranged,
    ): [string, OfficeAction][] =>
      Object.entries(ways).map(([item, way]) => [item, action(rectsFor(way), how)]);
    return Object.fromEntries([
      ...items(
        ALIGN_ITEMS,
        (way) => {
          // Several to the box around theirs: the page is then not asked.
          const to = rects.length > 1 ? rects[0]! : pageBox;
          return to ? BuiltFieldArrange.align(rects, way, to) : null;
        },
        'aligned',
      ),
      ...items(DISTRIBUTE_ITEMS, (way) => BuiltFieldArrange.distribute(rects, way), 'distributed'),
      ...items(MATCH_ITEMS, (way) => BuiltFieldArrange.match(rects, 0, way), 'matched'),
      ...items(
        CENTRE_ITEMS,
        (way) => (pageBox ? BuiltFieldArrange.centre(rects, way, pageBox) : null),
        'centred',
      ),
    ]);
  }, [picked, built, pageBox, place]);

  const onKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    if (event.ctrlKey || event.metaKey || event.altKey || inPanel(event)) return false;
    // ⇧ with H or V centres; L, R, T and B align with no ⇧.
    const key = event.shiftKey ? event.key.toUpperCase() : event.key.toLowerCase();
    const item = ARRANGE_KEYS[key];
    const action = item ? actions[item] : undefined;
    if (!action) return false;
    event.preventDefault();
    if (!action.disabled) action.run();
    return true;
  };

  return { actions, onKey };
}
