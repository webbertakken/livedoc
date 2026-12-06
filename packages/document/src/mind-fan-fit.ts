// What a Round layout checks before a child cluster stands somewhere round its parent
// (docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle"): its boxes clear of every other, its
// line from the parent past every box, and the lines already drawn past its boxes. Shared by the ring arrangement
// (mind-layout-fan.ts) and the two ranks round the root (mind-fan-pack.ts). Pure geometry.

import type { MindPoint } from './mind-layout-tree';
import type { MindGaps } from './mind-flow';
import {
  TAU,
  crosses,
  overlaps,
  segmentNear,
  shift,
  spokesBetween,
  turnFrom,
  type Box,
  type Segment,
} from './mind-flower-geometry';
import type { ShapeElement } from './index';
import * as trig from './exact-trig';

/** A node and everything under it, laid out round the node's centre. */
export type Cluster = {
  node: ShapeElement;
  /** Every box of the cluster, the node's own first. */
  boxes: Box[];
  /** Every line inside the cluster. */
  lines: Segment[];
  /** How far the cluster reaches from the node's centre. */
  reach: number;
  /** The box round all of its boxes. */
  bounds: Box;
  /** The node's children, each a cluster standing with its node's centre at `at`. */
  children: { cluster: Cluster; at: MindPoint }[];
};

/** Where a node's children may stand round it: from `start`, clockwise through `span`, but for the part of it left
 *  `open`, `at` that far into the sector and `span` wide; `incoming` are the lines that may come in to the node
 *  from its own parent, each kept clear (none for the root). */
export type Sector = {
  start: number;
  span: number;
  incoming: readonly Segment[];
  open?: { at: number; span: number };
};

/** The turn of a sector that children may stand in: all of it but its open part. */
export const roomIn = (sector: Sector) => sector.span - (sector.open?.span ?? 0);

/** The direction that stands `turn` into the room of a sector: its open part is passed over. */
export const angleAt = (sector: Sector, turn: number) =>
  sector.start + turn + (sector.open && turn > sector.open.at ? sector.open.span : 0);

/** How far into the room of a sector the direction `angle` stands: what `angleAt` undoes. */
export const turnAt = (sector: Sector, angle: number) => {
  const turn = turnFrom(angle, sector.start);
  return sector.open && turn > sector.open.at ? turn - sector.open.span : turn;
};

/** How a branch of the root stands: in front beside a back branch, behind a seam, or with no back branch by it. */
export type HubKind = 'whole' | 'front' | 'back';

export type Placed = {
  cluster: Cluster;
  at: MindPoint;
  boxes: Box[];
  lines: Segment[];
  /** The line to it from its parent as it is drawn, and every line that may be drawn once both stand on whole
   *  pixels, that one first. */
  spoke: Segment;
  spokes: Segment[];
  /** The box round all of the cluster's boxes, where it stands. */
  bounds: Box;
};

/** The directions a cluster is planned for, round the turn: a plan stands in for half a step either side. */
export const DIRECTIONS = 36;
export const DIRECTION = TAU / DIRECTIONS;

export const ORIGIN: MindPoint = { x: 0, y: 0 };

export const shiftLine = (s: Segment, by: MindPoint): Segment => ({
  from: { x: s.from.x + by.x, y: s.from.y + by.y },
  to: { x: s.to.x + by.x, y: s.to.y + by.y },
});

/** How far `p` is from the segment `a`-`b`. */
export function distanceToSegment(p: MindPoint, a: MindPoint, b: MindPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t =
    length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length));
  return trig.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Whether a child cluster standing at `at` clears its parent, the lines that may come in to the parent, and the
 * children already placed with their lines. Tests run in the child's own frame where they can, and on whole bounds first, so
 * a candidate far from everything costs a handful of comparisons.
 */
export function fits(
  cluster: Cluster,
  at: MindPoint,
  own: Box,
  incoming: readonly Segment[],
  placed: readonly Placed[],
  gaps: MindGaps,
): boolean {
  const clear = gaps.sibling / 2;
  const margin = gaps.child;
  const away = { x: -at.x, y: -at.y };
  const mine = shift(cluster.bounds, at);
  // A line, given where it stands, against the cluster's boxes in the cluster's own frame.
  const hits = (line: Segment, skipOwn: boolean) => {
    const rel = shiftLine(line, away);
    if (!segmentNear(rel, cluster.bounds, clear)) return false;
    return cluster.boxes.some(
      (b, i) => !(skipOwn && i === 0) && crosses(rel.from, rel.to, b, clear),
    );
  };
  if (overlaps(mine, own, margin) && cluster.boxes.some((b) => overlaps(shift(b, at), own, margin)))
    return false;
  const spokes = spokesBetween(own, shift(cluster.boxes[0]!, at));
  // The line to the child passes none of the child's own children.
  if (spokes.some((spoke) => hits(spoke, true))) return false;
  for (const line of incoming) if (hits(line, false)) return false;
  let lines: Segment[] | null = null;
  for (const p of placed) {
    for (const line of p.spokes) {
      if (distanceToSegment(at, line.from, line.to) >= cluster.reach + margin) continue;
      if (hits(line, false)) return false;
    }
    for (const spoke of spokes) {
      if (distanceToSegment(p.at, spoke.from, spoke.to) >= p.cluster.reach + margin) continue;
      if (
        segmentNear(spoke, p.bounds, clear) &&
        p.boxes.some((b) => crosses(spoke.from, spoke.to, b, clear))
      )
        return false;
    }
    // Only what lies where the two clusters' bounds meet can touch.
    if (!overlaps(mine, p.bounds, margin)) continue;
    const theirs = p.boxes.filter((t) => overlaps(t, mine, margin));
    const near = cluster.boxes
      .map((b) => shift(b, at))
      .filter((b) => overlaps(b, p.bounds, margin));
    if (near.some((b) => theirs.some((t) => overlaps(b, t, gaps.sibling)))) return false;
    for (const l of p.lines) {
      if (segmentNear(l, mine, clear) && near.some((b) => crosses(l.from, l.to, b, clear)))
        return false;
    }
    lines ??= cluster.lines.map((l) => shiftLine(l, at));
    for (const l of lines) {
      if (segmentNear(l, p.bounds, clear) && theirs.some((t) => crosses(l.from, l.to, t, clear)))
        return false;
    }
  }
  return true;
}

/** A child cluster as it stands at `at` round its parent `own`. */
export function placedAt(cluster: Cluster, at: MindPoint, own: Box): Placed {
  const boxes = cluster.boxes.map((b) => shift(b, at));
  const spokes = spokesBetween(own, boxes[0]!);
  return {
    cluster,
    at,
    boxes,
    lines: cluster.lines.map((l) => shiftLine(l, at)),
    spoke: spokes[0]!,
    spokes,
    bounds: shift(cluster.bounds, at),
  };
}
