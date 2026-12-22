// A shape added to a page in Editing (docs/specs/035-pdf-documents/objects.md "Shapes": Add, An added shape): its entry
// under a fresh object name, which tool drew it, its outline's corners in page space, whether the outline closes, its
// look as a restyle's keys and its place about the box around its corners; and the entry a line or shape drawn with a
// Shape tool makes. A copy of a shape the file came with holds its path over its points (shape-path.ts). Pure; plain
// values, checked as they arrive from other people's browsers.
import type { PagePoint } from './engine-contract';
import {
  PDF_MAX_COORDINATE,
  PDF_SHAPE_MAX_POINTS,
  PDF_SHAPE_PATH_MAX_POINTS,
  PDF_SHAPE_PATH_WIDTH_MAX_PT,
} from './limits';
import { MarkDrawing, type MarkShape } from './mark-drawing';
import { ObjectPlace, type ObjectBounds } from './object-place';
import { ObjectOrder } from './object-order';
import { ShapeLook, type ShapeRestyle } from './shape-look';
import { ShapePath } from './shape-path';

/** The Shape tools whose drawing is page content in Editing. */
export const ADDED_SHAPE_KINDS = ['line', 'rectangle', 'ellipse', 'polygon'] as const;
export type AddedShapeKind = (typeof ADDED_SHAPE_KINDS)[number];

/** An added shape as the live changes hold it: its place's and its look's properties beside its own. */
export type AddedShapeEntry = ObjectPlace &
  ShapeRestyle & {
    readonly kind: 'shape';
    readonly shape: AddedShapeKind | 'path';
    readonly points: readonly number[];
    readonly closed: boolean;
    /** A `path`'s own: its segments over the points, and what a Shape tool never draws. */
    readonly path?: ShapePath;
  };

/** An added shape as read: what drew it, its corners, the box around them, its place about it and its look. */
export type AddedShapeRead = {
  readonly shape: AddedShapeKind | 'path';
  readonly points: readonly PagePoint[];
  readonly closed: boolean;
  readonly path?: ShapePath;
  readonly box: ObjectBounds;
  readonly place: ObjectPlace;
  readonly look: ShapeRestyle;
  /** Its rank in the page's draw order (objects.md "Arranging"). */
  readonly order?: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const coordinate = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= PDF_MAX_COORDINATE;

/** The box around corners. */
function boxOf(points: readonly PagePoint[]): ObjectBounds {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export const AddedShape = {
  /**
   * The entry of a line or shape a Shape tool drew, as the marks draw it, in `look`: its outline's corners, closed
   * for every kind but a line. Null where it draws no outline, or past PDF_SHAPE_MAX_POINTS.
   */
  of: (kind: AddedShapeKind, shape: MarkShape, look: ShapeRestyle): AddedShapeEntry | null => {
    const [stroke] = MarkDrawing.of(shape).strokes;
    if (!stroke || stroke.points.length < 2 || stroke.points.length > PDF_SHAPE_MAX_POINTS)
      return null;
    return {
      kind: 'shape',
      shape: kind,
      points: stroke.points.flatMap(({ x, y }) => [x, y]),
      closed: kind !== 'line',
      ...look,
    };
  },

  /** An added shape as the live changes hold it; null where a property is outside its limits, or malformed. */
  parse: (value: unknown): AddedShapeRead | null => {
    if (!isRecord(value) || value.kind !== 'shape') return null;
    const { shape, points, closed } = value;
    const drawn = shape === 'path';
    if (!drawn && !ADDED_SHAPE_KINDS.includes(shape as AddedShapeKind)) return null;
    if (typeof closed !== 'boolean') return null;
    if (
      !Array.isArray(points) ||
      points.length < 4 ||
      points.length % 2 !== 0 ||
      points.length > (drawn ? PDF_SHAPE_PATH_MAX_POINTS : PDF_SHAPE_MAX_POINTS) * 2 ||
      !points.every(coordinate)
    )
      return null;
    const corners = Array.from({ length: points.length / 2 }, (_, at) => ({
      x: points[at * 2] as number,
      y: points[at * 2 + 1] as number,
    }));
    const place = ObjectPlace.parse({ ...value, kind: 'object' });
    const look = drawn
      ? ShapeLook.parse(value, [0, PDF_SHAPE_PATH_WIDTH_MAX_PT])
      : ShapeLook.parse(value);
    const order = ObjectOrder.parse(value.order);
    const path = drawn ? ShapePath.parse(value.path, corners.length) : undefined;
    if (!place || !look || order === null || path === null) return null;
    return {
      shape: shape as AddedShapeRead['shape'],
      points: corners,
      closed,
      ...(path ? { path } : {}),
      box: path ? ShapePath.bounds(path, corners) : boxOf(corners),
      place,
      look,
      ...(order === undefined ? {} : { order }),
    };
  },
} as const;
