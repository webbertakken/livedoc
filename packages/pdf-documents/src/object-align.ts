// Aligning, distributing and matching the size of a page's pictures and shapes (docs/specs/035-pdf-documents/
// objects.md "Arranging": An object's box, Align, Distribute, Match size): each object's box the box around its
// outline as it stands, and the place each is given. Pure geometry in page space.
import { ObjectPlace, type ObjectBounds } from './object-place';

/** Format > Align objects' ways. */
export const ALIGN_WAYS = ['left', 'centre', 'right', 'top', 'middle', 'bottom'] as const;
export type AlignWay = (typeof ALIGN_WAYS)[number];

/** Format > Distribute's ways. */
export const DISTRIBUTE_WAYS = ['horizontally', 'vertically'] as const;
export type DistributeWay = (typeof DISTRIBUTE_WAYS)[number];

/** Format > Match size's ways. */
export const MATCH_WAYS = ['width', 'height', 'both'] as const;
export type MatchWay = (typeof MATCH_WAYS)[number];

/** Format > Centre on page's ways. */
export const CENTRE_WAYS = ['across', 'up', 'both'] as const;
export type CentreWay = (typeof CENTRE_WAYS)[number];

/** An object as aligning reckons it: its bounds as read and its place now. */
export type PlacedObject = {
  readonly bounds: ObjectBounds;
  readonly place: ObjectPlace | undefined;
};

// Less than this is no move: a place moved by a rounding's worth changes nothing.
const STILL_PT = 0.001;

/** The box around boxes. */
const around = (boxes: readonly ObjectBounds[]): ObjectBounds => [
  Math.min(...boxes.map(([left]) => left)),
  Math.min(...boxes.map(([, bottom]) => bottom)),
  Math.max(...boxes.map(([, , right]) => right)),
  Math.max(...boxes.map(([, , , top]) => top)),
];

/** The box around an object's outline as it stands. */
const boxOf = ({ bounds, place }: PlacedObject): ObjectBounds => {
  const corners = ObjectPlace.corners(place, bounds);
  return [
    Math.min(...corners.map(({ x }) => x)),
    Math.min(...corners.map(({ y }) => y)),
    Math.max(...corners.map(({ x }) => x)),
    Math.max(...corners.map(({ y }) => y)),
  ];
};

/** Each object's place moved across and up as `by` says; null where none moves. */
function movedBy(
  objects: readonly PlacedObject[],
  by: readonly { readonly x: number; readonly y: number }[],
): (ObjectPlace | null)[] | null {
  const places = objects.map(({ place }, at) => {
    const { x, y } = by[at]!;
    return Math.abs(x) < STILL_PT && Math.abs(y) < STILL_PT
      ? null
      : ObjectPlace.moved(place, { x, y });
  });
  return places.some(Boolean) ? places : null;
}

export const ObjectAlign = {
  box: boxOf,

  /**
   * Each object's place aligned as `way` says: several to the box around theirs, one to `page`. Null where none moves;
   * an object that stays is null in its place.
   */
  align: (
    objects: readonly PlacedObject[],
    way: AlignWay,
    page: ObjectBounds,
  ): (ObjectPlace | null)[] | null => {
    if (objects.length === 0) return null;
    const boxes = objects.map(boxOf);
    const [left, bottom, right, top] = objects.length === 1 ? page : around(boxes);
    const by = boxes.map(([l, b, r, t]) => {
      switch (way) {
        case 'left':
          return { x: left - l, y: 0 };
        case 'centre':
          return { x: (left + right) / 2 - (l + r) / 2, y: 0 };
        case 'right':
          return { x: right - r, y: 0 };
        case 'top':
          return { x: 0, y: top - t };
        case 'middle':
          return { x: 0, y: (bottom + top) / 2 - (b + t) / 2 };
        case 'bottom':
          return { x: 0, y: bottom - b };
      }
    });
    return movedBy(objects, by);
  },

  /**
   * Each object's place moved as one, so the box around theirs stands at `page`'s middle across, up or both
   * (objects.md "Arranging": Centre on page). Null where none moves.
   */
  centre: (
    objects: readonly PlacedObject[],
    way: CentreWay,
    page: ObjectBounds,
  ): (ObjectPlace | null)[] | null => {
    if (objects.length === 0) return null;
    const [left, bottom, right, top] = around(objects.map(boxOf));
    const [pageLeft, pageBottom, pageRight, pageTop] = page;
    const by = {
      x: way === 'up' ? 0 : (pageLeft + pageRight) / 2 - (left + right) / 2,
      y: way === 'across' ? 0 : (pageBottom + pageTop) / 2 - (bottom + top) / 2,
    };
    return movedBy(
      objects,
      objects.map(() => by),
    );
  },

  /**
   * Each object's place distributed as `way` says: the two outermost stay, the gaps between neighbouring boxes made
   * equal, in the order of their left sides or their bottoms. Null with fewer than three, or where none moves.
   */
  distribute: (
    objects: readonly PlacedObject[],
    way: DistributeWay,
  ): (ObjectPlace | null)[] | null => {
    if (objects.length < 3) return null;
    const across = way === 'horizontally';
    const spans = objects.map((object, at) => {
      const [l, b, r, t] = boxOf(object);
      return { at, from: across ? l : b, to: across ? r : t };
    });
    const sorted = [...spans].sort((a, b) => a.from - b.from || a.at - b.at);
    const first = sorted[0]!;
    const end = Math.max(...spans.map(({ to }) => to));
    const taken = spans.reduce((sum, { from, to }) => sum + (to - from), 0);
    const gap = (end - first.from - taken) / (spans.length - 1);
    const by = objects.map(() => ({ x: 0, y: 0 }));
    let next = first.from;
    for (const { at, from, to } of sorted) {
      const shift = next - from;
      by[at] = across ? { x: shift, y: 0 } : { x: 0, y: shift };
      next += to - from + gap;
    }
    return movedBy(objects, by);
  },

  /**
   * Each object's place sized so its sides as it stands unturned are the key object's (`key`, its index), about its
   * own middle, as `way` says. Null with fewer than two, or where none changes; the key object is null in its place.
   */
  match: (
    objects: readonly PlacedObject[],
    key: number,
    way: MatchWay,
  ): (ObjectPlace | null)[] | null => {
    const keyed = objects[key];
    if (objects.length < 2 || !keyed) return null;
    const sides = ({ bounds, place }: PlacedObject) => {
      const [left, bottom, right, top] = ObjectPlace.box(place, bounds);
      return {
        width: (right - left) * Math.abs(place?.scaleX ?? 1),
        height: (top - bottom) * Math.abs(place?.scaleY ?? 1),
      };
    };
    const target = sides(keyed);
    const places = objects.map((object, at) => {
      if (at === key) return null;
      const [left, bottom, right, top] = ObjectPlace.box(object.place, object.bounds);
      const own = { width: right - left, height: top - bottom };
      const now = sides(object);
      const width =
        way !== 'height' && own.width > 0 && Math.abs(now.width - target.width) >= STILL_PT;
      const height =
        way !== 'width' && own.height > 0 && Math.abs(now.height - target.height) >= STILL_PT;
      if (!width && !height) return null;
      return ObjectPlace.scaledTo(object.place, {
        ...(width ? { scaleX: target.width / own.width } : {}),
        ...(height ? { scaleY: target.height / own.height } : {}),
      });
    });
    return places.some(Boolean) ? places : null;
  },
} as const;
