// What a key does to the pictures and shapes selected (docs/specs/035-pdf-documents/objects.md "Placing": Selected,
// "Pictures": Crop, "Selecting": With several selected): Delete or Backspace deletes them; an arrow moves them
// PDF_MARK_NUDGE_PT the way it points on screen, ⇧ PDF_MARK_NUDGE_FAR_PT; with one selected, ⌥ and an arrow resize it,
// the right side and the top moving, and in cropping an arrow cuts the side it points to, ⌥ gives it back. Pure.
import {
  ObjectPlace,
  PageView,
  PDF_MARK_NUDGE_FAR_PT,
  PDF_MARK_NUDGE_PT,
  type PageMatrix,
  type PageObject,
  type PagePoint,
} from '@livedoc/pdf-documents';
import { objectHandlePlaces, sideToward, type ObjectPlaceChange } from './pdf-object-gesture';
import type { ObjectPlaced } from './usePdfObjectWrites';

/** Each arrow's way on screen, in view units. */
const ARROWS: Readonly<Record<string, PagePoint>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** What a key asks: the objects deleted, or given places; null where the key is none of theirs. */
export type ObjectKeyAct =
  | { readonly kind: 'remove' }
  | {
      readonly kind: 'place';
      readonly placed: readonly ObjectPlaced[];
      readonly change: ObjectPlaceChange;
    }
  | { readonly kind: 'none' };

/** A drag along the object's own sides, turned onto the page as the object stands. */
function turnedBy(by: PagePoint, degrees: number): PagePoint {
  const angle = (degrees * Math.PI) / 180;
  return {
    x: Math.cos(angle) * by.x - Math.sin(angle) * by.y,
    y: Math.sin(angle) * by.x + Math.cos(angle) * by.y,
  };
}

/**
 * What `event` does to `objects`, the selected, each at the place `placeOf` gives it, on a page drawn by `matrix`.
 * `cropping`: whether the one selected is in cropping. Null where the key is none of theirs; `none` where it is,
 * yet changes nothing.
 */
export function objectKeyAct(
  objects: readonly PageObject[],
  event: { readonly key: string; readonly shiftKey: boolean; readonly altKey: boolean },
  {
    placeOf,
    matrix,
    cropping,
  }: {
    placeOf: (object: PageObject) => ObjectPlace | undefined;
    matrix: PageMatrix;
    cropping: boolean;
  },
): ObjectKeyAct | null {
  if (event.key === 'Delete' || event.key === 'Backspace') return { kind: 'remove' };
  const arrow = ARROWS[event.key];
  const [one] = objects;
  if (!arrow || !one) return null;
  const step = event.shiftKey ? PDF_MARK_NUDGE_FAR_PT : PDF_MARK_NUDGE_PT;
  const single = objects.length === 1;
  if (single && cropping) {
    const place = placeOf(one);
    // The side the arrow points to on screen moves toward the middle, or away with ⌥.
    const side = sideToward(objectHandlePlaces(place, one.bounds, matrix, 0).handles, arrow);
    const from = side && PageView.toPage(matrix, side.at);
    const middle = ObjectPlace.pivot(place, one.bounds);
    const length = from ? Math.hypot(middle.x - from.x, middle.y - from.y) : 0;
    if (!side || !from || length === 0) return { kind: 'none' };
    const way = (event.altKey ? -step : step) / length;
    const by = { x: (middle.x - from.x) * way, y: (middle.y - from.y) * way };
    const cut = ObjectPlace.cropped(place, one.bounds, side.handle, by);
    return { kind: 'place', placed: [{ object: one, place: cut }], change: 'cropped' };
  }
  if (event.altKey) {
    // Several are moved, never resized, by the keys.
    if (!single) return null;
    const place = placeOf(one);
    // The right side and the top move: → and ↑ grow it, ← and ↓ shrink it.
    const handle = arrow.x === 0 ? ({ x: 0, y: 1 } as const) : ({ x: 1, y: 0 } as const);
    const grow = arrow.x === 0 ? -arrow.y : arrow.x;
    const by = turnedBy(
      handle.x === 0 ? { x: 0, y: grow * step } : { x: grow * step, y: 0 },
      place?.turn ?? 0,
    );
    const sized = ObjectPlace.sized(place, one.bounds, handle, by, true);
    return { kind: 'place', placed: [{ object: one, place: sized }], change: 'resized' };
  }
  // The way the arrow points on screen, carried onto the page.
  const origin = PageView.toPage(matrix, { x: 0, y: 0 });
  const to = PageView.toPage(matrix, { x: arrow.x * step, y: arrow.y * step });
  if (!origin || !to) return null;
  const by = { x: to.x - origin.x, y: to.y - origin.y };
  return {
    kind: 'place',
    placed: objects.map((object) => ({ object, place: ObjectPlace.moved(placeOf(object), by) })),
    change: 'moved',
  };
}
