// An added shape's path (docs/specs/035-pdf-documents/objects.md "Shapes": A shape of the file's own): any outline a
// page may draw, of several runs, straight and curved, where a Shape tool draws one of corners alone. Its segments are
// a letter each over the shape's points; beside them its fill rule, a dash that is none of the line styles, how its
// lines end and meet, and the box it is cut to. Pure; plain values, checked as they arrive from other people's browsers.
import type { PagePoint } from './engine-contract';
import { PDF_MAX_COORDINATE, PDF_SHAPE_PATH_MAX_DASHES } from './limits';
import type { ObjectBounds } from './object-place';

/** How many points each segment takes: a move, a line, a curve (its two handles, then its end), a close. */
const TAKES = { M: 1, L: 1, C: 3, Z: 0 } as const;
type Letter = keyof typeof TAKES;

export type ShapeCap = 'round' | 'square';
export type ShapeJoin = 'round' | 'bevel';

export type ShapePath = {
  /** A letter a segment, in the order drawn: `M` a move, `L` a line, `C` a curve, `Z` a close. */
  readonly segments: string;
  /** Filled by the even-odd rule; absent for the nonzero one. */
  readonly evenOdd?: true;
  /** Lengths on and off, in points, where they are none of the line styles'; and how far in it starts. */
  readonly dash?: readonly number[];
  readonly phase?: number;
  /** How its lines end and meet; absent for a flat end and a pointed corner. */
  readonly cap?: ShapeCap;
  readonly join?: ShapeJoin;
  /** The box it is drawn within, in page space; absent where nothing cuts it. */
  readonly clip?: ObjectBounds;
};

/** A segment of a path with the points it takes. */
export type PathStep = { readonly kind: Letter; readonly points: readonly PagePoint[] };

const SEGMENTS = /^M[MLCZ]*$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const within = (value: unknown, most: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= most;

function clipOf(value: unknown): ObjectBounds | null {
  if (!Array.isArray(value) || value.length !== 4) return null;
  if (!value.every((side) => within(side, PDF_MAX_COORDINATE))) return null;
  const [left, bottom, right, top] = value as [number, number, number, number];
  return left <= right && bottom <= top ? [left, bottom, right, top] : null;
}

/** Where a curve's coordinate turns between its ends, as shares of the way along it. */
function turnsOf(from: number, one: number, two: number, to: number): number[] {
  const a = -from + 3 * one - 3 * two + to;
  const b = 2 * (from - 2 * one + two);
  const c = one - from;
  const roots =
    Math.abs(a) < 1e-9
      ? b === 0
        ? []
        : [-c / b]
      : (() => {
          const root = b * b - 4 * a * c;
          if (root < 0) return [];
          return [(-b + Math.sqrt(root)) / (2 * a), (-b - Math.sqrt(root)) / (2 * a)];
        })();
  return roots.filter((t) => t > 0 && t < 1);
}

const along = (t: number, from: number, one: number, two: number, to: number): number => {
  const u = 1 - t;
  return u * u * u * from + 3 * u * u * t * one + 3 * u * t * t * two + t * t * t * to;
};

/** The least and the most a coordinate of a curve reaches. */
const reachOf = (from: number, one: number, two: number, to: number): number[] => [
  to,
  ...turnsOf(from, one, two, to).map((t) => along(t, from, one, two, to)),
];

export const ShapePath = {
  /** How many points `segments` takes. */
  takes: (segments: string): number =>
    [...segments].reduce((sum, letter) => sum + TAKES[letter as Letter], 0),

  /** A path over `count` points as an entry holds it; null where it is malformed or outside its limits. */
  parse: (value: unknown, count: number): ShapePath | null => {
    if (!isRecord(value)) return null;
    const { segments, evenOdd, dash, phase, cap, join, clip } = value;
    if (typeof segments !== 'string' || segments.length > count * 2 || !SEGMENTS.test(segments))
      return null;
    if (ShapePath.takes(segments) !== count) return null;
    if (evenOdd !== undefined && evenOdd !== true) return null;
    if (
      dash !== undefined &&
      !(
        Array.isArray(dash) &&
        dash.length > 0 &&
        dash.length <= PDF_SHAPE_PATH_MAX_DASHES &&
        dash.every((step) => within(step, PDF_MAX_COORDINATE) && step >= 0) &&
        dash.some((step) => step > 0)
      )
    )
      return null;
    if (phase !== undefined && !within(phase, PDF_MAX_COORDINATE)) return null;
    if (cap !== undefined && cap !== 'round' && cap !== 'square') return null;
    if (join !== undefined && join !== 'round' && join !== 'bevel') return null;
    const cut = clip === undefined ? undefined : clipOf(clip);
    if (cut === null) return null;
    return {
      segments,
      ...(evenOdd ? { evenOdd } : {}),
      ...(dash ? { dash: [...(dash as number[])] } : {}),
      ...(phase ? { phase } : {}),
      ...(cap ? { cap } : {}),
      ...(join ? { join } : {}),
      ...(cut ? { clip: cut } : {}),
    };
  },

  /** The path's segments, each with the points it takes. */
  steps: ({ segments }: Pick<ShapePath, 'segments'>, points: readonly PagePoint[]): PathStep[] => {
    let at = 0;
    return [...segments].map((letter) => {
      const kind = letter as Letter;
      const taken = points.slice(at, at + TAKES[kind]);
      at += TAKES[kind];
      return { kind, points: taken };
    });
  },

  /** The box around what the path outlines, a curve as far as it reaches, cut to its clip. */
  bounds: (path: ShapePath, points: readonly PagePoint[]): ObjectBounds => {
    const xs: number[] = [];
    const ys: number[] = [];
    let from: PagePoint = points[0] ?? { x: 0, y: 0 };
    for (const step of ShapePath.steps(path, points)) {
      const to = step.points.at(-1);
      if (!to) continue;
      if (step.kind === 'C') {
        const [one, two] = step.points as [PagePoint, PagePoint, PagePoint];
        xs.push(...reachOf(from.x, one.x, two.x, to.x));
        ys.push(...reachOf(from.y, one.y, two.y, to.y));
      } else {
        xs.push(to.x);
        ys.push(to.y);
      }
      from = to;
    }
    const box: ObjectBounds = [
      xs.reduce((least, x) => Math.min(least, x), Infinity),
      ys.reduce((least, y) => Math.min(least, y), Infinity),
      xs.reduce((most, x) => Math.max(most, x), -Infinity),
      ys.reduce((most, y) => Math.max(most, y), -Infinity),
    ];
    const { clip } = path;
    if (!clip) return box;
    const left = Math.min(Math.max(box[0], clip[0]), clip[2]);
    const bottom = Math.min(Math.max(box[1], clip[1]), clip[3]);
    return [
      left,
      bottom,
      Math.max(left, Math.min(box[2], clip[2])),
      Math.max(bottom, Math.min(box[3], clip[3])),
    ];
  },
} as const;
