// A branch of a Round map as a body (docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle"):
// the outline round its boxes, the shadow that outline casts as seen from the root, how far it reaches back towards
// the root, and whether a line crosses it. Seen from outside, a set and its convex hull hide the same turn, so the
// hull's corners are all a shadow is read from. Pure geometry.

import type { MindPoint } from './mind-layout-tree';
import type { Box } from './mind-flower-geometry';
import * as trig from './exact-trig';

const cross = (o: MindPoint, a: MindPoint, b: MindPoint) =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** The convex hull of `points` (Andrew's monotone chain): its corners in order, the inside on one side throughout. */
export function hullOf(points: readonly MindPoint[]): MindPoint[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length < 3) return sorted;
  const half = (from: readonly MindPoint[]) => {
    const chain: MindPoint[] = [];
    for (const p of from) {
      while (chain.length >= 2 && cross(chain.at(-2)!, chain.at(-1)!, p) <= 0) chain.pop();
      chain.push(p);
    }
    chain.pop();
    return chain;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** The outline round `boxes`, each grown by `by`. */
export const outlineOf = (boxes: readonly Box[], by: number): MindPoint[] =>
  hullOf(
    boxes.flatMap((b) => [
      { x: b.x0 - by, y: b.y0 - by },
      { x: b.x1 + by, y: b.y0 - by },
      { x: b.x1 + by, y: b.y1 + by },
      { x: b.x0 - by, y: b.y1 + by },
    ]),
  );

/** How far an outline reaches back towards the root from its own centre, standing in direction `angle`. */
export function nearReach(hull: readonly MindPoint[], angle: number): number {
  const ux = trig.cos(angle);
  const uy = trig.sin(angle);
  let reach = -Infinity;
  for (const p of hull) reach = Math.max(reach, -(p.x * ux + p.y * uy));
  return reach;
}

/**
 * The turn an outline standing at `at` hides as seen from `eye`: where it starts and where it ends, both measured
 * clockwise from `angle`, the direction the outline stands in. The eye is outside the outline and in front of it.
 */
export function spanFrom(
  hull: readonly MindPoint[],
  at: MindPoint,
  eye: MindPoint,
  angle: number,
): { from: number; to: number } {
  let from = Infinity;
  let to = -Infinity;
  for (const p of hull) {
    let turn = trig.atan2(at.y + p.y - eye.y, at.x + p.x - eye.x) - angle;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    if (turn < from) from = turn;
    if (turn > to) to = turn;
  }
  return { from, to };
}

/** Whether the segment from `a` to `b` passes through the outline standing at `at`; along its edge is not through. */
export function crossesHull(
  a: MindPoint,
  b: MindPoint,
  hull: readonly MindPoint[],
  at: MindPoint,
): boolean {
  // Clip the segment to the inside of each edge in turn (Cyrus-Beck): what is left is the part inside.
  let enter = 0;
  let leave = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  for (let i = 0; i < hull.length; i++) {
    const v = hull[i]!;
    const w = hull[(i + 1) % hull.length]!;
    const ex = w.x - v.x;
    const ey = w.y - v.y;
    const inside = ex * (a.y - at.y - v.y) - ey * (a.x - at.x - v.x);
    const rate = ex * dy - ey * dx;
    if (rate === 0) {
      if (inside <= 0) return false;
      continue;
    }
    const t = -inside / rate;
    if (rate > 0) enter = Math.max(enter, t);
    else leave = Math.min(leave, t);
    if (enter >= leave) return false;
  }
  return leave - enter > 1e-9;
}
