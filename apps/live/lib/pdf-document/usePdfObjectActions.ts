'use client';

// The Object tool and what Format does to the object it selects (docs/specs/035-pdf-documents/objects.md "Selecting",
// "Placing"): the toolbar's Object tool and View > Edit objects take it in hand, checked while it is; taking it again
// or Escape puts it down, and leaving Editing does too. Taking it puts the Text box tool down and writes what was
// typed. With an object selected, Format > Flip flips it and Format > Rotate turns it a quarter. Only in Editing,
// which only an Editor reaches.
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { ObjectPlace } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { EDIT_OBJECTS } from './pdf-menus';
import { TURN_ITEMS } from './pdf-mark-turns';
import type { PdfObjectEdits } from './usePdfObjectEdits';
import { objectKey } from './usePdfObjectEdits';
import type { PdfTextEdits } from './usePdfTextEdits';

/** Format > Flip's items, by the way each flips. */
export const FLIP_ITEMS = {
  'flip-horizontally': 'horizontal',
  'flip-vertically': 'vertical',
} as const;

export function usePdfObjectActions(
  edits: Pick<PdfObjectEdits, 'tool' | 'selection' | 'places' | 'place'>,
  text: Pick<PdfTextEdits, 'tool' | 'settle'>,
  editing: boolean,
): OfficeActions {
  const { tool, selection, places, place } = edits;
  const inHand = useSyncExternalStore(tool.subscribe, tool.inHand, () => false);
  const chosen = useSyncExternalStore(selection.subscribe, selection.get, () => null);
  // Leaving Editing puts the tool down; putting it down lets the object go.
  useEffect(() => {
    if (!editing) tool.set(false);
  }, [editing, tool]);
  useEffect(() => {
    if (!inHand) selection.set(null);
  }, [inHand, selection]);
  // Escape puts the tool down, once no drag has taken it.
  useEffect(() => {
    if (!inHand) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) tool.set(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inHand, tool]);

  return useMemo((): OfficeActions => {
    if (!editing) return {};
    const toggle: OfficeActions = {
      [EDIT_OBJECTS]: {
        run: () => {
          if (!inHand) {
            text.settle();
            text.tool.set(false);
          }
          tool.set(!inHand);
        },
        checked: inHand,
      },
    };
    if (!inHand || !chosen) return toggle;
    const current = places.get(objectKey(chosen.page, chosen.object.index));
    const flips = Object.fromEntries(
      Object.entries(FLIP_ITEMS).map(([item, axis]) => [
        item,
        {
          run: () =>
            place(chosen.page, chosen.object, ObjectPlace.flipped(current, axis), 'flipped'),
        },
      ]),
    );
    const turns = Object.fromEntries(
      Object.entries(TURN_ITEMS).map(([item, way]) => [
        item,
        {
          run: () =>
            place(
              chosen.page,
              chosen.object,
              ObjectPlace.quarter(current, way === 'clockwise'),
              'rotated',
            ),
        },
      ]),
    );
    return { ...toggle, ...flips, ...turns };
  }, [editing, inHand, chosen, places, place, tool, text]);
}
