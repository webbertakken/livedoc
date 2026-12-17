// A picture's or a shape's place (docs/specs/035-pdf-documents/objects.md "Placing"): how far it is moved across and
// up its page, its width and height as shares of its own, how far it is turned anticlockwise and whether it is
// flipped, each absent where it is the object's own. About its middle as read it is sized and flipped along the page's
// axes, then turned, then moved. And the gestures that change a place: a drag, a handle, the rotate handle, a flip, a
// quarter turn. Pure geometry in page space; plain values, checked as they arrive from other people's browsers.
import type { PageMatrix, PagePoint } from './engine-contract';
import { PDF_OBJECT_MIN_SIZE_PT, PDF_OBJECT_MOVE_MAX_PT, PDF_OBJECT_SCALE_MAX } from './limits';
import { PageView } from './page-view';
import { cosSinOf } from './turn-geometry';

/** An object's place, each property absent where it is the object's own. */
export type ObjectPlace = {
  readonly moveX?: number;
  readonly moveY?: number;
  readonly scaleX?: number;
  readonly scaleY?: number;
  readonly turn?: number;
  readonly flipX?: true;
  readonly flipY?: true;
};

/** The properties of a place, in the order the layout names them. */
export const OBJECT_PLACE_KEYS = [
  'moveX',
  'moveY',
  'scaleX',
  'scaleY',
  'turn',
  'flipX',
  'flipY',
] as const satisfies readonly (keyof ObjectPlace)[];

/** An object's bounds as read: `[left, bottom, right, top]` in page space. */
export type ObjectBounds = readonly [number, number, number, number];

/** A handle on an object's outline: which way it moves its sides, across and up, as the object stands unturned. */
export type ObjectHandle = { readonly x: -1 | 0 | 1; readonly y: -1 | 0 | 1 };

/** Every handle, corners first then sides, as an outline draws them. */
export const OBJECT_HANDLES: readonly ObjectHandle[] = [
  { x: -1, y: 1 },
  { x: 1, y: 1 },
  { x: 1, y: -1 },
  { x: -1, y: -1 },
  { x: 0, y: 1 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
  { x: -1, y: 0 },
];

// A side narrower than this as read is a line's: it is never sized, since a share of nothing is nothing.
const FLAT_PT = 0.01;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** An angle as -180 (exclusive) to 180 degrees. */
const wrapped = (degrees: number): number => {
  const whole = (((degrees + 180) % 360) + 360) % 360;
  return whole === 0 ? 180 : whole - 180;
};

/** A place as it is worked out: any value, its own ones still in. */
type Working = {
  moveX?: number;
  moveY?: number;
  scaleX?: number;
  scaleY?: number;
  turn?: number;
  flipX?: boolean;
  flipY?: boolean;
};

/** The place with its own values left out: no move, scale 1, upright, unflipped. */
function trimmed(place: Working): ObjectPlace {
  const out: { -readonly [K in keyof ObjectPlace]: ObjectPlace[K] } = {};
  if (place.moveX) out.moveX = place.moveX;
  if (place.moveY) out.moveY = place.moveY;
  if (place.scaleX !== undefined && place.scaleX !== 1) out.scaleX = place.scaleX;
  if (place.scaleY !== undefined && place.scaleY !== 1) out.scaleY = place.scaleY;
  if (place.turn) out.turn = place.turn;
  if (place.flipX) out.flipX = true;
  if (place.flipY) out.flipY = true;
  return out;
}

const middleOf = ([left, bottom, right, top]: ObjectBounds): PagePoint => ({
  x: (left + right) / 2,
  y: (bottom + top) / 2,
});

/** A point of the page turned `degrees` anticlockwise about the origin. */
const turned = ({ x, y }: PagePoint, degrees: number): PagePoint => {
  const [cos, sin] = cosSinOf(degrees);
  return { x: cos * x - sin * y, y: sin * x + cos * y };
};

export const ObjectPlace = {
  /** A place as the live changes hold it; null where a property is outside its limits, or the entry no object's. */
  parse: (value: unknown): ObjectPlace | null => {
    if (!isRecord(value) || value.kind !== 'object') return null;
    const { moveX, moveY, scaleX, scaleY, turn, flipX, flipY } = value;
    for (const move of [moveX, moveY])
      if (move !== undefined && (!finite(move) || Math.abs(move) > PDF_OBJECT_MOVE_MAX_PT))
        return null;
    for (const scale of [scaleX, scaleY])
      if (scale !== undefined && (!finite(scale) || scale <= 0 || scale > PDF_OBJECT_SCALE_MAX))
        return null;
    if (turn !== undefined && (!finite(turn) || Math.abs(turn) >= 360)) return null;
    for (const flip of [flipX, flipY]) if (flip !== undefined && flip !== true) return null;
    return trimmed({ moveX, moveY, scaleX, scaleY, turn, flipX, flipY } as Working);
  },

  /** Whether a place is the object's own: nothing moved, sized, turned or flipped. */
  isOwn: (place: ObjectPlace | undefined): boolean =>
    !place || OBJECT_PLACE_KEYS.every((key) => place[key] === undefined),

  /** Whether two places are the same. */
  same: (a: ObjectPlace | undefined, b: ObjectPlace | undefined): boolean =>
    OBJECT_PLACE_KEYS.every((key) => a?.[key] === b?.[key]),

  /** What sets `to` over `from`: the properties that differ, and those `to` takes away. */
  delta: (
    from: ObjectPlace | undefined,
    to: ObjectPlace,
  ): { set: Partial<Record<keyof ObjectPlace, unknown>>; unset: (keyof ObjectPlace)[] } => {
    const set: Partial<Record<keyof ObjectPlace, unknown>> = {};
    const unset: (keyof ObjectPlace)[] = [];
    for (const key of OBJECT_PLACE_KEYS) {
      if (to[key] === from?.[key]) continue;
      if (to[key] === undefined) unset.push(key);
      else set[key] = to[key];
    }
    return { set, unset };
  },

  /** What carries the object as read to where its place puts it, about `bounds`' middle. */
  matrix: (place: ObjectPlace | undefined, bounds: ObjectBounds): PageMatrix => {
    const middle = middleOf(bounds);
    const [cos, sin] = cosSinOf(place?.turn ?? 0);
    const sx = (place?.scaleX ?? 1) * (place?.flipX ? -1 : 1);
    const sy = (place?.scaleY ?? 1) * (place?.flipY ? -1 : 1);
    const steps: PageMatrix[] = [
      [1, 0, 0, 1, -middle.x, -middle.y],
      [sx, 0, 0, sy, 0, 0],
      [cos, sin, -sin, cos, 0, 0],
      [1, 0, 0, 1, middle.x + (place?.moveX ?? 0), middle.y + (place?.moveY ?? 0)],
    ];
    return steps.reduce((inner, outer) => PageView.compose(inner, outer));
  },

  /** The object's outline where its place puts it: its bounds' corners from the bottom left, anticlockwise. */
  corners: (place: ObjectPlace | undefined, bounds: ObjectBounds): readonly PagePoint[] => {
    const matrix = ObjectPlace.matrix(place, bounds);
    const [left, bottom, right, top] = bounds;
    return [
      { x: left, y: bottom },
      { x: right, y: bottom },
      { x: right, y: top },
      { x: left, y: top },
    ].map((corner) => PageView.toView(matrix, corner));
  },

  /** Where the object turns now: its middle as read, moved. */
  pivot: (place: ObjectPlace | undefined, bounds: ObjectBounds): PagePoint => {
    const middle = middleOf(bounds);
    return { x: middle.x + (place?.moveX ?? 0), y: middle.y + (place?.moveY ?? 0) };
  },

  /** The place moved `by` more, in page points, held within its limits. */
  moved: (place: ObjectPlace | undefined, by: PagePoint): ObjectPlace =>
    trimmed({
      ...place,
      moveX: clamp((place?.moveX ?? 0) + by.x, -PDF_OBJECT_MOVE_MAX_PT, PDF_OBJECT_MOVE_MAX_PT),
      moveY: clamp((place?.moveY ?? 0) + by.y, -PDF_OBJECT_MOVE_MAX_PT, PDF_OBJECT_MOVE_MAX_PT),
    }),

  /**
   * The place with `handle` dragged `by` points on the page: its side or corner moved, the opposite one staying; a
   * corner keeps the proportions unless `free`. No side nearer its opposite than PDF_OBJECT_MIN_SIZE_PT, none sized
   * past PDF_OBJECT_SCALE_MAX; a side flat as read is never sized.
   */
  sized: (
    place: ObjectPlace | undefined,
    bounds: ObjectBounds,
    handle: ObjectHandle,
    by: PagePoint,
    free = false,
  ): ObjectPlace => {
    const [left, bottom, right, top] = bounds;
    const own = { x: right - left, y: top - bottom };
    const scale = { x: place?.scaleX ?? 1, y: place?.scaleY ?? 1 };
    const flip = { x: place?.flipX ? -1 : 1, y: place?.flipY ? -1 : 1 };
    // The drag as the object stands unturned, and as its flips turn its handles round.
    const along = turned(by, -(place?.turn ?? 0));
    const sizeOf = (axis: 'x' | 'y', way: number, pull: number): number => {
      if (own[axis] < FLAT_PT || way === 0) return scale[axis];
      const size = own[axis] * scale[axis] + way * flip[axis] * pull;
      return clamp(size, PDF_OBJECT_MIN_SIZE_PT, own[axis] * PDF_OBJECT_SCALE_MAX) / own[axis];
    };
    let next = { x: sizeOf('x', handle.x, along.x), y: sizeOf('y', handle.y, along.y) };
    const corner = handle.x !== 0 && handle.y !== 0 && own.x >= FLAT_PT && own.y >= FLAT_PT;
    if (corner && !free) {
      // One share for both ways: the mean of what each asks, held within both ways' limits.
      const share = (next.x / scale.x + next.y / scale.y) / 2;
      const least = Math.max(
        PDF_OBJECT_MIN_SIZE_PT / (own.x * scale.x),
        PDF_OBJECT_MIN_SIZE_PT / (own.y * scale.y),
      );
      const most = Math.min(PDF_OBJECT_SCALE_MAX / scale.x, PDF_OBJECT_SCALE_MAX / scale.y);
      const held = clamp(share, Math.min(least, most), most);
      next = { x: scale.x * held, y: scale.y * held };
    }
    // The middle moves half of what each side moved, the way its handle points, turned onto the page.
    const shift = turned(
      {
        x: (handle.x * flip.x * own.x * (next.x - scale.x)) / 2,
        y: (handle.y * flip.y * own.y * (next.y - scale.y)) / 2,
      },
      place?.turn ?? 0,
    );
    const sized = ObjectPlace.moved(place, shift);
    return trimmed({ ...sized, scaleX: next.x, scaleY: next.y });
  },

  /** The place turned to stand at `degrees` anticlockwise of its own. */
  turnedTo: (place: ObjectPlace | undefined, degrees: number): ObjectPlace =>
    trimmed({ ...place, turn: wrapped(degrees) }),

  /** The place turned a quarter more: anticlockwise, or clockwise. */
  quarter: (place: ObjectPlace | undefined, clockwise: boolean): ObjectPlace =>
    ObjectPlace.turnedTo(place, (place?.turn ?? 0) + (clockwise ? -90 : 90)),

  /** The place flipped about its middle: across (horizontally) or up and down (vertically). */
  flipped: (place: ObjectPlace | undefined, axis: 'horizontal' | 'vertical'): ObjectPlace => {
    const key = axis === 'horizontal' ? 'flipX' : 'flipY';
    return trimmed({ ...place, [key]: !place?.[key] });
  },
} as const;
