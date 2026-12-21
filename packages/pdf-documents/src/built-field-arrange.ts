// Aligning, distributing, matching and centring fields built here (docs/specs/035-pdf-documents/building-fields.md
// "Arranging fields": Aligning, Centring on the page): a field's box is its rectangle in page space, reckoned as an
// object standing as read, so the objects' rules apply unchanged. Each answer is a field's new rectangle, null where
// it stays; null whole where none moves. Pure.
import {
  ObjectAlign,
  type AlignWay,
  type CentreWay,
  type DistributeWay,
  type MatchWay,
} from './object-align';
import type { ObjectBounds, ObjectPlace } from './object-place';

/** The rectangles as objects standing as read. */
const placed = (rects: readonly ObjectBounds[]) =>
  rects.map((bounds) => ({ bounds, place: undefined }));

/** Each rectangle as its place gives it, null where it has none. */
function rectsOf(
  rects: readonly ObjectBounds[],
  places: readonly (ObjectPlace | null)[] | null,
): (ObjectBounds | null)[] | null {
  if (!places) return null;
  return places.map((place, at) => (place ? ObjectAlign.box({ bounds: rects[at]!, place }) : null));
}

export const BuiltFieldArrange = {
  /** Several to the box around theirs, one to `page`. */
  align: (rects: readonly ObjectBounds[], way: AlignWay, page: ObjectBounds) =>
    rectsOf(rects, ObjectAlign.align(placed(rects), way, page)),
  /** Three or more, the two outermost staying. */
  distribute: (rects: readonly ObjectBounds[], way: DistributeWay) =>
    rectsOf(rects, ObjectAlign.distribute(placed(rects), way)),
  /** Two or more to the key field's (`key`, its index), each about its own middle. */
  match: (rects: readonly ObjectBounds[], key: number, way: MatchWay) =>
    rectsOf(rects, ObjectAlign.match(placed(rects), key, way)),
  /** Moved as one to `page`'s middle. */
  centre: (rects: readonly ObjectBounds[], way: CentreWay, page: ObjectBounds) =>
    rectsOf(rects, ObjectAlign.centre(placed(rects), way, page)),
} as const;
