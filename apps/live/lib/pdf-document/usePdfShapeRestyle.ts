'use client';

// Restyling the shape the Object tool selects (docs/specs/035-pdf-documents/objects.md "Shapes": What restyles it):
// with a path selected in Editing, the Shape group's Colour sets its outline, led by None, and its Fill its inside,
// led by None, blank over a pattern; Format > Opacity, Line width and Line style set their steps, as for a mark, each
// checked where the shape holds it. What it holds is its look as read with its restyle over it. Each set is one step
// of undo. A picture, a form object or a shading offers nothing.
import { useMemo, useSyncExternalStore } from 'react';
import { ShapeLook, type ShapeRestyle } from '@livedoc/pdf-documents';
import type { OfficeColours } from '@/components/office/OfficeColourControl';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { OPACITY_ITEMS, STYLE_ITEMS, WIDTH_ITEMS } from './pdf-mark-restyle';
import { FILL_COLOUR, TOOL_COLOUR } from './pdf-toolbar';
import { PdfObjectSelection } from './pdf-object-selection';
import { objectKey, type PdfObjectEdits } from './usePdfObjectEdits';

/** What restyles the shape selected: the toolbar's colours and Format's steps; null while no path is selected. */
export type PdfShapeRestyle = { readonly colours: OfficeColours; readonly actions: OfficeActions };

const stepsOf = <T>(
  items: Readonly<Record<string, T>>,
  held: T | undefined,
  run: (value: T) => void,
): OfficeActions =>
  Object.fromEntries(
    Object.entries(items).map(([id, value]) => [
      id,
      { run: () => run(value), checked: held === value },
    ]),
  );

export function usePdfShapeRestyle(
  edits: Pick<PdfObjectEdits, 'tool' | 'selection' | 'restyles' | 'restyle'>,
  editing: boolean,
): PdfShapeRestyle | null {
  const { tool, selection, restyles, restyle } = edits;
  const inHand = useSyncExternalStore(tool.subscribe, tool.inHand, () => false);
  const selected = useSyncExternalStore(selection.subscribe, selection.get, () => null);
  return useMemo(() => {
    // One shape alone (objects.md "Several selected").
    const chosen = PdfObjectSelection.one(selected);
    const read = chosen?.object.look;
    if (!editing || !inHand || !chosen || !read) return null;
    const { page, object } = chosen;
    const held = restyles.get(objectKey(page, object.name));
    const look = ShapeLook.restyled(read, held);
    const set = (change: ShapeRestyle) => restyle(page, object, { ...held, ...change });
    const colours: OfficeColours = {
      [TOOL_COLOUR]: {
        read: () => look.stroke,
        set: (colour) => set({ stroke: colour ?? 'none' }),
        leading: 'None',
      },
      [FILL_COLOUR]: {
        read: () => (look.fill === 'pattern' ? null : look.fill),
        set: (colour) => set({ fill: colour ?? 'none' }),
        leading: 'None',
      },
    };
    const actions: OfficeActions = {
      ...stepsOf(OPACITY_ITEMS, look.opacity, (opacity) => set({ opacity })),
      ...stepsOf(WIDTH_ITEMS, look.stroke ? look.lineWidth : undefined, (lineWidth) =>
        set({ lineWidth }),
      ),
      ...stepsOf(STYLE_ITEMS, look.stroke ? look.lineStyle : undefined, (lineStyle) =>
        set({ lineStyle }),
      ),
    };
    return { colours, actions };
  }, [editing, inHand, selected, restyles, restyle]);
}
