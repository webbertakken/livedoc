// A shape cut where redactions cover it (docs/specs/035-pdf-documents/redaction-and-protection.md "What applying does
// to the content": shapes are cut). Pure geometry in page space: a stroked outline keeps only its runs outside every
// box, a filled outline only its area outside every box, so nothing of a shape under a mark is left in the file.
import type { Box } from './mark';

export type CutPoint = { readonly x: number; readonly y: number };

/** An outline as straight runs: its points in order, and whether it closes back to its first. */
export type CutOutline = { readonly points: readonly CutPoint[]; readonly closed: boolean };

/** Parts of a segment shorter than this, in points, are dropped. */
const EPSILON = 1e-6;

/** Where along a → b, from 0 to 1, the segment is inside `box`; null where it is not. */
function insideSpan(
  a: CutPoint,
  b: CutPoint,
  [left, bottom, right, top]: Box,
): [number, number] | null {
  let from = 0;
  let to = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  // Liang–Barsky: each side of the box narrows the span.
  const sides: [number, number][] = [
    [-dx, a.x - left],
    [dx, right - a.x],
    [-dy, a.y - bottom],
    [dy, top - a.y],
  ];
  for (const [p, q] of sides) {
    if (Math.abs(p) < EPSILON) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) from = Math.max(from, t);
    else to = Math.min(to, t);
    if (from > to) return null;
  }
  return to - from > EPSILON ? [from, to] : null;
}

const along = (a: CutPoint, b: CutPoint, t: number): CutPoint => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

/** The spans of a → b outside every box, in order. */
function outsideSpans(a: CutPoint, b: CutPoint, boxes: readonly Box[]): [number, number][] {
  const inside = boxes
    .map((box) => insideSpan(a, b, box))
    .filter((span): span is [number, number] => span !== null)
    .sort((m, n) => m[0] - n[0]);
  const out: [number, number][] = [];
  let at = 0;
  for (const [from, to] of inside) {
    if (from - at > EPSILON) out.push([at, from]);
    at = Math.max(at, to);
  }
  if (1 - at > EPSILON) out.push([at, 1]);
  return out;
}

/** A half-plane a polygon is clipped to: the points where `keeps` holds, and where an edge crosses its line. */
type HalfPlane = {
  readonly keeps: (point: CutPoint) => boolean;
  readonly cross: (a: CutPoint, b: CutPoint) => CutPoint;
};

const vertical = (x: number, keepLeft: boolean): HalfPlane => ({
  keeps: (point) => (keepLeft ? point.x <= x : point.x >= x),
  cross: (a, b) => along(a, b, (x - a.x) / (b.x - a.x)),
});

const horizontal = (y: number, keepBelow: boolean): HalfPlane => ({
  keeps: (point) => (keepBelow ? point.y <= y : point.y >= y),
  cross: (a, b) => along(a, b, (y - a.y) / (b.y - a.y)),
});

/** Sutherland–Hodgman: `polygon` within every plane. */
function clipped(polygon: readonly CutPoint[], planes: readonly HalfPlane[]): CutPoint[] {
  let points = [...polygon];
  for (const plane of planes) {
    if (points.length === 0) break;
    const next: CutPoint[] = [];
    points.forEach((point, at) => {
      const before = points[(at + points.length - 1) % points.length]!;
      const inHere = plane.keeps(point);
      if (inHere !== plane.keeps(before)) next.push(plane.cross(before, point));
      if (inHere) next.push(point);
    });
    points = next;
  }
  return points;
}

const area = (points: readonly CutPoint[]): number =>
  Math.abs(
    points.reduce((sum, point, at) => {
      const next = points[(at + 1) % points.length]!;
      return sum + point.x * next.y - next.x * point.y;
    }, 0) / 2,
  );

/** What of `polygon` is outside `box`: four pieces at most, left, right, above and below it, none overlapping. */
function outsideOf(polygon: readonly CutPoint[], [left, bottom, right, top]: Box): CutPoint[][] {
  const regions: HalfPlane[][] = [
    [vertical(left, true)],
    [vertical(right, false)],
    [vertical(left, false), vertical(right, true), horizontal(top, false)],
    [vertical(left, false), vertical(right, true), horizontal(bottom, true)],
  ];
  return regions
    .map((planes) => clipped(polygon, planes))
    .filter((piece) => piece.length >= 3 && area(piece) > EPSILON);
}

const meets = (outline: CutOutline, [left, bottom, right, top]: Box): boolean =>
  outline.points.some(({ x, y }) => x >= left && x <= right && y >= bottom && y <= top) ||
  outline.points.some((point, at) => {
    const next = outline.points[at + 1] ?? (outline.closed ? outline.points[0] : undefined);
    return next !== undefined && insideSpan(point, next, [left, bottom, right, top]) !== null;
  });

/** An outline as it fills: closed, whether or not it says so. */
const filled = (outline: CutOutline): CutOutline =>
  outline.closed ? outline : { ...outline, closed: true };

/** Whether a point is within what the outlines fill, or on ground they go round. */
const within = (outlines: readonly CutOutline[], x: number, y: number): boolean =>
  outlines.some(({ points }) => {
    let inside = false;
    points.forEach((a, at) => {
      const b = points[(at + 1) % points.length]!;
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x)
        inside = !inside;
    });
    return inside;
  });

export const RedactionCut = {
  /** Whether an edge of what an outline fills passes under a box. */
  edgeUnder: (outline: CutOutline, boxes: readonly Box[]): boolean =>
    boxes.some((box) => meets(filled(outline), box)),

  /** Whether what the outlines fill reaches under a box, an edge of it or its inside. */
  fillsUnder: (outlines: readonly CutOutline[], box: Box): boolean =>
    outlines.some((outline) => meets(filled(outline), box)) ||
    within(outlines, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2),

  /** Whether any run of the outlines passes under a box. */
  touches: (outlines: readonly CutOutline[], boxes: readonly Box[]): boolean =>
    outlines.some((outline) => boxes.some((box) => meets(outline, box))),

  /** The runs of the outlines outside every box, each an open polyline; an outline no box meets, as it is. */
  strokes: (outlines: readonly CutOutline[], boxes: readonly Box[]): CutOutline[] =>
    outlines.flatMap((outline) => {
      if (boxes.every((box) => !meets(outline, box))) return [outline];
      const { points, closed } = outline;
      const path = closed && points.length > 1 ? [...points, points[0]!] : points;
      const runs: CutPoint[][] = [];
      let run: CutPoint[] = [];
      let joined = false;
      for (let at = 0; at + 1 < path.length; at += 1) {
        const a = path[at]!;
        const b = path[at + 1]!;
        const spans = outsideSpans(a, b, boxes);
        for (const [from, to] of spans) {
          // A span carries on the run only where it starts where the last one ended.
          if (!(joined && from <= EPSILON)) {
            if (run.length > 1) runs.push(run);
            run = [along(a, b, from)];
          }
          run.push(along(a, b, to));
          joined = to >= 1 - EPSILON;
        }
        if (spans.length === 0) joined = false;
      }
      if (run.length > 1) runs.push(run);
      return runs.map((each) => ({ points: each, closed: false }));
    }),

  /** The areas the outlines fill outside every box, each a closed polygon. */
  fills: (outlines: readonly CutOutline[], boxes: readonly Box[]): CutOutline[] =>
    outlines
      .filter(({ points }) => points.length >= 3)
      .flatMap(({ points }) =>
        boxes.reduce<CutPoint[][]>(
          (pieces, box) => pieces.flatMap((piece) => outsideOf(piece, box)),
          [[...points]],
        ),
      )
      .map((points) => ({ points, closed: true })),
} as const;
