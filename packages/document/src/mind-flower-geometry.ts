// The geometry the Round layout works in (mind-layout-fan.ts): boxes and lines relative to a centre, and the
// tests that keep them apart. Pure.

import type { MindPoint } from './mind-layout-tree';
import * as trig from './exact-trig';

export type Box = { x0: number; y0: number; x1: number; y1: number };
export type Segment = { from: MindPoint; to: MindPoint };

export const boxOf = (x: number, y: number, w: number, h: number): Box => ({
  x0: x,
  y0: y,
  x1: x + w,
  y1: y + h,
});

export const centredBox = (p: MindPoint, w: number, h: number): Box =>
  boxOf(p.x - w / 2, p.y - h / 2, w, h);

export const middle = (b: Box): MindPoint => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });

export const shift = (b: Box, by: MindPoint): Box => ({
  x0: b.x0 + by.x,
  y0: b.y0 + by.y,
  x1: b.x1 + by.x,
  y1: b.y1 + by.y,
});

/** The box round all of `boxes`. */
export const boundsOf = (boxes: readonly Box[]): Box => ({
  x0: Math.min(...boxes.map((b) => b.x0)),
  y0: Math.min(...boxes.map((b) => b.y0)),
  x1: Math.max(...boxes.map((b) => b.x1)),
  y1: Math.max(...boxes.map((b) => b.y1)),
});

/** Whether a segment's own bounds meet `b` grown by `by`. */
export const segmentNear = (s: { from: MindPoint; to: MindPoint }, b: Box, by: number) =>
  Math.max(s.from.x, s.to.x) >= b.x0 - by &&
  Math.min(s.from.x, s.to.x) <= b.x1 + by &&
  Math.max(s.from.y, s.to.y) >= b.y0 - by &&
  Math.min(s.from.y, s.to.y) <= b.y1 + by;

export const overlaps = (a: Box, b: Box, by: number) =>
  a.x0 < b.x1 + by && b.x0 < a.x1 + by && a.y0 < b.y1 + by && b.y0 < a.y1 + by;

/** How far a box's farthest corner is from the origin. */
export const farthest = (b: Box) => trig.hypot(Math.max(-b.x0, b.x1), Math.max(-b.y0, b.y1));

/** Half a box's diagonal: how far it reaches from its middle, whichever way. */
export const reachOf = (n: { width: number; height: number }) => trig.hypot(n.width, n.height) / 2;

export const pointAt = (radius: number, angle: number): MindPoint => ({
  x: radius * trig.cos(angle),
  y: radius * trig.sin(angle),
});

export const TAU = Math.PI * 2;

/** `angle` measured clockwise from `from`, in [0, a full turn). */
export const turnFrom = (angle: number, from: number) => (((angle - from) % TAU) + TAU) % TAU;

/** Whether the segment from `p` to `q` passes through `b` grown by `by` (Liang-Barsky). */
export function crosses(p: MindPoint, q: MindPoint, b: Box, by: number): boolean {
  // A segment whose own bounds miss the box misses the box.
  if (Math.max(p.x, q.x) < b.x0 - by || Math.min(p.x, q.x) > b.x1 + by) return false;
  if (Math.max(p.y, q.y) < b.y0 - by || Math.min(p.y, q.y) > b.y1 + by) return false;
  let t0 = 0;
  let t1 = 1;
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const clips: [number, number][] = [
    [-dx, p.x - (b.x0 - by)],
    [dx, b.x1 + by - p.x],
    [-dy, p.y - (b.y0 - by)],
    [dy, b.y1 + by - p.y],
  ];
  for (const [d, r] of clips) {
    if (d === 0) {
      if (r < 0) return false;
      continue;
    }
    const t = r / d;
    if (d < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
  }
  return t0 < t1;
}

/**
 * The middle of the face of `b` a straight connector towards `towards` leaves through: the face the ray from the
 * box's middle crosses first, as the connector's own anchors choose it (anchor-choice.ts) for a plain box.
 */
export function faceTowards(b: Box, towards: MindPoint): MindPoint {
  const c = middle(b);
  const dx = towards.x - c.x;
  const dy = towards.y - c.y;
  const hw = (b.x1 - b.x0) / 2 || 1;
  const hh = (b.y1 - b.y0) / 2 || 1;
  if (dx === 0 && dy === 0) return { x: b.x1, y: c.y };
  // The ray leaves through a side face when it is flatter than the box's diagonal.
  if (Math.abs(dx) * hh >= Math.abs(dy) * hw) return { x: dx > 0 ? b.x1 : b.x0, y: c.y };
  return { x: c.x, y: dy > 0 ? b.y1 : b.y0 };
}

/** The straight connector between two boxes, face to face, as it is drawn. */
export const spokeBetween = (from: Box, to: Box): Segment => ({
  from: faceTowards(from, middle(to)),
  to: faceTowards(to, middle(from)),
});

/**
 * The faces of `b` a connector towards `towards` may leave through once both boxes stand on whole pixels: the one
 * `faceTowards` picks first, and the neighbouring one too when the direction is within a pixel of the box's
 * diagonal, where rounding may turn the choice.
 */
export function facesTowards(b: Box, towards: MindPoint): MindPoint[] {
  const c = middle(b);
  const dx = towards.x - c.x;
  const dy = towards.y - c.y;
  const hw = (b.x1 - b.x0) / 2 || 1;
  const hh = (b.y1 - b.y0) / 2 || 1;
  const first = faceTowards(b, towards);
  if (Math.abs(Math.abs(dx) * hh - Math.abs(dy) * hw) > hw + hh) return [first];
  const side = { x: dx > 0 ? b.x1 : b.x0, y: c.y };
  const level = { x: c.x, y: dy > 0 ? b.y1 : b.y0 };
  return first.y === c.y ? [first, level] : [first, side];
}

/** Every straight connector that may be drawn between two boxes once they stand on whole pixels, the one that is
 *  drawn where they stand now first. */
export const spokesBetween = (from: Box, to: Box): Segment[] =>
  facesTowards(from, middle(to)).flatMap((a) =>
    facesTowards(to, middle(from)).map((z) => ({ from: a, to: z })),
  );
