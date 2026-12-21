'use client';

// The Object tool and what Format does to the object it selects (docs/specs/035-pdf-documents/objects.md "Selecting",
// "Placing"): the toolbar's Object tool and View > Edit objects take it in hand, checked while it is; taking it again
// or Escape puts it down, and leaving Editing does too. Taking it puts the Text box tool down and writes what was
// typed. With an object selected, Format > Flip flips it and Format > Rotate turns it a quarter; with a picture
// selected, Format > Crop puts it into cropping and takes it out, checked while it is, as do Escape and selecting
// another object. Only in Editing, which only an Editor reaches.
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { ObjectPlace } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { CROP_PICTURE, EDIT_OBJECTS } from './pdf-menus';
import { TURN_ITEMS } from './pdf-mark-turns';
import type { PdfObjectEdits } from './usePdfObjectEdits';
import { objectKey } from './usePdfObjectEdits';
import { PdfObjectSelection } from './pdf-object-selection';
import type { PdfTextEdits } from './usePdfTextEdits';

/** Format > Flip's items, by the way each flips. */
export const FLIP_ITEMS = {
  'flip-horizontally': 'horizontal',
  'flip-vertically': 'vertical',
} as const;

export function usePdfObjectActions(
  edits: Pick<PdfObjectEdits, 'tool' | 'selection' | 'cropping' | 'places' | 'place'>,
  text: Pick<PdfTextEdits, 'tool' | 'settle'>,
  editing: boolean,
): OfficeActions {
  const { tool, selection, cropping, places, place } = edits;
  const inHand = useSyncExternalStore(tool.subscribe, tool.inHand, () => false);
  const selected = useSyncExternalStore(selection.subscribe, selection.get, () => null);
  // Flip, Rotate and Crop act on one object alone (objects.md "Several selected").
  const chosen = PdfObjectSelection.one(selected);
  const isCropping = useSyncExternalStore(cropping.subscribe, cropping.inHand, () => false);
  // Another object selected, or none, ends cropping.
  useEffect(() => cropping.set(false), [selected, cropping]);
  // Escape ends cropping before it puts the tool down.
  useEffect(() => {
    if (!isCropping) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      cropping.set(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isCropping, cropping]);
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
    const current = places.get(objectKey(chosen.page, chosen.object.name));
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
    const crop: OfficeActions =
      chosen.object.kind === 'picture'
        ? { [CROP_PICTURE]: { run: () => cropping.set(!isCropping), checked: isCropping } }
        : {};
    return { ...toggle, ...flips, ...turns, ...crop };
  }, [editing, inHand, chosen, places, place, tool, text, cropping, isCropping]);
}
