// The stretches a drawn path runs through (docs/specs/008-canvas/arrow-route-behind.md "How"): its lines, and its
// curves as short chords. Each says how far from its chord the drawing can reach, so a box that no stretch reaches is
// a box the drawing does not touch. Read off the path itself, so it holds for every arrow style and finish. Pure.

import type { Point, Rect } from './geometry-primitives';

/** A piece of a path: the chord from `a` to `b`, and the most the drawing strays from it. */
export type Stretch = { a: Point; b: Point; reach: number };

// Chords a curve is cut into: each cut quarters the stray, so 16 keep a 2,000 px bow within a few px of its chords.
const CURVE_CHORDS = 16;

const PATH_TOKENS = /[MLQC]|[^\sMLQC]+/g;
const PAIRS = { M: 1, L: 1, Q: 2, C: 3 } as const;

const between = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

// A Bézier cut at `t`: the control points of the part before it and of the part after (de Casteljau).
function cutAt(points: readonly Point[], t: number): [Point[], Point[]] {
  const before: Point[] = [];
  const after: Point[] = [];
  let row = [...points];
  while (row.length > 0) {
    before.push(row[0]!);
    after.unshift(row[row.length - 1]!);
    row = row.slice(1).map((p, i) => between(row[i]!, p, t));
  }
  return [before, after];
}

function distanceToChord(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length2 = dx * dx + dy * dy;
  const t = length2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2 : 0;
  const on = between(a, b, Math.max(0, Math.min(1, t)));
  return Math.hypot(p.x - on.x, p.y - on.y);
}

// A Bézier never leaves the hull of its control points, so no part of a chord's piece is farther from the chord than
// its farthest control point.
function chordsOf(points: readonly Point[], reach: number): Stretch[] {
  const out: Stretch[] = [];
  let rest = [...points];
  for (let left = CURVE_CHORDS; left > 0; left--) {
    const [piece, after] = left > 1 ? cutAt(rest, 1 / left) : [rest, []];
    const a = piece[0]!;
    const b = piece[piece.length - 1]!;
    const stray = Math.max(...piece.slice(1, -1).map((p) => distanceToChord(p, a, b)));
    out.push({ a, b, reach: reach + stray });
    rest = after;
  }
  return out;
}

/** The stretches of a path of absolute M, L, Q and C commands, each reaching `reach` to either side. Null when the path
 *  holds anything else, for then nothing is known about where it runs. */
export function pathStretches(d: string, reach: number): Stretch[] | null {
  const tokens = d.match(PATH_TOKENS) ?? [];
  const out: Stretch[] = [];
  let at: Point | null = null;
  let i = 0;
  while (i < tokens.length) {
    const command = tokens[i++]!;
    if (!(command in PAIRS)) return null;
    const points: Point[] = [];
    for (let k = 0; k < PAIRS[command as keyof typeof PAIRS]; k++) {
      const p = { x: Number(tokens[i++]), y: Number(tokens[i++]) };
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
      points.push(p);
    }
    const end = points[points.length - 1]!;
    if (command !== 'M') {
      if (!at) return null;
      if (command === 'L') out.push({ a: at, b: end, reach });
      else out.push(...chordsOf([at, ...points], reach));
    }
    at = end;
  }
  return out;
}

/** Whether a stretch comes within its reach of a box (never no when it does; a corner is rounded up to its square). */
export function stretchReaches({ a, b, reach }: Stretch, box: Rect): boolean {
  // The part of the chord inside the box grown by the reach (Liang-Barsky).
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const x0 = box.x - reach - a.x;
  const x1 = box.x + box.width + reach - a.x;
  if (dx === 0) {
    if (x0 > 0 || x1 < 0) return false;
  } else {
    t0 = Math.max(t0, Math.min(x0 / dx, x1 / dx));
    t1 = Math.min(t1, Math.max(x0 / dx, x1 / dx));
    if (t0 > t1) return false;
  }
  const dy = b.y - a.y;
  const y0 = box.y - reach - a.y;
  const y1 = box.y + box.height + reach - a.y;
  if (dy === 0) return y0 <= 0 && y1 >= 0;
  return Math.max(t0, Math.min(y0 / dy, y1 / dy)) <= Math.min(t1, Math.max(y0 / dy, y1 / dy));
}
