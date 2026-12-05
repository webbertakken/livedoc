// The Round layout (docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle").
//
// One move, made at every level: a node's children FAN out round it, away from the line that comes in from its own
// parent, each child a cluster made the same way. The root's children use the whole turn; a branch's children (the
// root's grandchildren) the whole turn but the way back to the root; every deeper node's children fan to either side
// of the direction away from its parent. Round a node, its children stand on one, two or three rings, inner and outer
// taking turns, so the line to an outer child runs between two inner ones and the clusters interlock; the rings are
// the smallest that hold them. Nothing overlaps and no line passes a box but its own two ends.
//
// Pure geometry over the tree. Deterministic and a fixed point: every node's children read clockwise from the line
// coming in to it (the root's from the seam, mind-order.ts), the order they are placed in; the caller rounds.

import {
  centre,
  isPlaced,
  kidsOf,
  type MindLayout,
  type MindPoint,
  type Tree,
} from './mind-layout-tree';
import type { MindGaps } from './mind-flow';
import { BUBBLE_SEAM } from './mind-order';
import {
  TAU,
  centredBox,
  crosses,
  farthest,
  overlaps,
  pointAt,
  boundsOf,
  segmentNear,
  shift,
  spokeBetween,
  turnFrom,
  type Box,
  type Segment,
} from './mind-flower-geometry';
import type { ShapeElement } from './index';

/** A node and everything under it, laid out round the node's centre. */
type Cluster = {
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

/** Where a node's children may stand round it: from `start`, clockwise through `span`; `back` is the direction the
 *  line from its own parent comes in from, kept clear (none for the root). */
type Sector = { start: number; span: number; back: number | null };

type Placed = {
  cluster: Cluster;
  at: MindPoint;
  boxes: Box[];
  lines: Segment[];
  spoke: Segment;
  /** The box round all of the cluster's boxes, where it stands. */
  bounds: Box;
};

/** How far along its ring a child moves per step of the sweep, in pixels, and the bounds on that step in radians. */
const ARC_STEP = 20;
const FINEST_STEP = 0.004;
const COARSEST_STEP = 0.06;
/** The most rings of children round a node, and how far apart they may stand, as shares of the largest child's
 *  reach. */
const MOST_RINGS = 3;
const RING_SHARES = [1, 1.5] as const;
/** How many places a child tries between its ring and half a step beyond it, so the clusters interlock. */
const LIFTS = 2;
/** How many bisections find the smallest inner ring, and how near it they settle, as a share of the ring. */
const SEARCHES = 12;
const PRECISION = 0.015;
/** The directions a cluster is planned for, round the turn: a plan stands in for half a step either side. */
const DIRECTIONS = 36;
const DIRECTION = TAU / DIRECTIONS;
/** The angle kept clear either side of the line coming in to a branch from the root. */
const CORRIDOR = 0.2;
/** How far either side of the direction away from its parent a deeper node's children fan, in radians. */
const FAN = 1.3;

const ORIGIN: MindPoint = { x: 0, y: 0 };

const shiftLine = (s: Segment, by: MindPoint): Segment => ({
  from: { x: s.from.x + by.x, y: s.from.y + by.y },
  to: { x: s.to.x + by.x, y: s.to.y + by.y },
});

/** How far `p` is from the segment `a`-`b`. */
function distanceToSegment(p: MindPoint, a: MindPoint, b: MindPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t =
    length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Whether a child cluster standing at `at` clears its parent, the line coming in to the parent, and the children
 * already placed with their lines. Tests run in the child's own frame where they can, and on whole bounds first, so
 * a candidate far from everything costs a handful of comparisons.
 */
function fits(
  cluster: Cluster,
  at: MindPoint,
  own: Box,
  back: number | null,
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
  const spoke = spokeBetween(own, shift(cluster.boxes[0]!, at));
  // The line to the child passes none of the child's own children.
  if (hits(spoke, true)) return false;
  if (back !== null) {
    // The line coming in to the parent comes from about `back`: every direction within half a plan's step.
    for (const d of [-DIRECTION / 2, 0, DIRECTION / 2]) {
      if (hits({ from: ORIGIN, to: pointAt(1e6, back + d) }, false)) return false;
    }
  }
  let lines: Segment[] | null = null;
  for (const p of placed) {
    if (distanceToSegment(at, p.spoke.from, p.spoke.to) < cluster.reach + margin) {
      if (hits(p.spoke, false)) return false;
    }
    if (distanceToSegment(p.at, spoke.from, spoke.to) < p.cluster.reach + margin) {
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
function placedAt(cluster: Cluster, at: MindPoint, own: Box): Placed {
  const boxes = cluster.boxes.map((b) => shift(b, at));
  return {
    cluster,
    at,
    boxes,
    lines: cluster.lines.map((l) => shiftLine(l, at)),
    spoke: spokeBetween(own, boxes[0]!),
    bounds: shift(cluster.bounds, at),
  };
}

type Rings = { inner: number; step: number; rings: number };

/**
 * The children round a node in order, clockwise through the sector from `offset` into it, child i on ring i mod
 * `rings`, each at the first angle where it fits on its ring or up to half a step beyond. Null when they do not fit.
 */
function sweep(
  count: number,
  clusterAt: (index: number, angle: number) => Cluster,
  own: Box,
  sector: Sector,
  shape: Rings,
  gaps: MindGaps,
  offset = 0,
): Placed[] | null {
  const placed: Placed[] = [];
  let cursor = offset;
  for (let i = 0; i < count; i++) {
    const ring = shape.inner + (i % shape.rings) * shape.step;
    const step = Math.min(COARSEST_STEP, Math.max(FINEST_STEP, ARC_STEP / ring));
    let done: Placed | null = null;
    for (let turn = cursor; turn <= sector.span && !done; turn += step) {
      const angle = sector.start + turn;
      const cluster = clusterAt(i, angle);
      for (let lift = 0; lift < LIFTS && !done; lift++) {
        const at = pointAt(ring + (lift * shape.step) / (2 * LIFTS), angle);
        if (!fits(cluster, at, own, sector.back, placed, gaps)) continue;
        done = placedAt(cluster, at, own);
        cursor = turn + step;
      }
    }
    if (!done) return null;
    placed.push(done);
  }
  return placed;
}

/** The children round a node on the fewest, smallest rings that hold them, spread to the middle of the sector. */
function arrange(
  count: number,
  clusterAt: (index: number) => Cluster,
  exactAt: (index: number, angle: number) => Cluster,
  own: Box,
  sector: Sector,
  gaps: MindGaps,
): Placed[] {
  const reaches = Array.from({ length: count }, (_, i) => clusterAt(i).reach);
  const biggest = Math.max(...reaches);
  const first = farthest(own) + gaps.child + Math.min(...reaches);
  let best: { placed: Placed[]; extent: number; shape: Rings } | null = null;
  for (let rings = 1; rings <= MOST_RINGS && rings <= count; rings++) {
    let improved = false;
    for (const share of RING_SHARES) {
      const shapeAt = (inner: number): Rings => ({ inner, step: biggest * share, rings });
      let lo = first;
      let hi = first;
      const fixed = (i: number) => clusterAt(i);
      let found = sweep(count, fixed, own, sector, shapeAt(hi), gaps);
      for (let i = 0; !found && i < 24; i++) {
        lo = hi;
        hi = hi * 1.3 + 1;
        found = sweep(count, fixed, own, sector, shapeAt(hi), gaps);
      }
      if (!found) continue;
      for (let i = 0; i < SEARCHES && hi - lo > hi * PRECISION; i++) {
        const m = (lo + hi) / 2;
        const attempt = sweep(count, fixed, own, sector, shapeAt(m), gaps);
        if (attempt) {
          hi = m;
          found = attempt;
        } else lo = m;
      }
      const extent = Math.max(...found.map((p) => Math.hypot(p.at.x, p.at.y) + p.cluster.reach));
      if (!best || extent < best.extent) {
        best = { placed: found, extent, shape: shapeAt(hi) };
        improved = true;
      }
    }
    // One ring more than the best so far only spreads the children thinner.
    if (!improved && best) break;
  }
  const { placed, shape } = best!;
  // The sector left over shared before the first child and after the last, so the children stand balanced round
  // the direction away from the parent, and a lone first branch of the root points east. This last sweep plans each
  // child for the exact direction it is tried in, so what is under it fans away from its parent where it stands.
  const last = turnFrom(Math.atan2(placed.at(-1)!.at.y, placed.at(-1)!.at.x), sector.start);
  const slack = Math.max(0, sector.span - last);
  return (
    sweep(count, exactAt, own, sector, shape, gaps, slack > FINEST_STEP ? slack / 2 : 0) ??
    sweep(count, exactAt, own, sector, shape, gaps) ??
    placed
  );
}

/** The sector a node's children fan through, from the direction its own parent's line comes in from. */
function sectorOf(depth: number, outward: number): Sector {
  if (depth === 0) return { start: BUBBLE_SEAM, span: TAU, back: null };
  const back = outward + Math.PI;
  if (depth === 1) return { start: back + CORRIDOR, span: TAU - 2 * CORRIDOR, back };
  return { start: outward - FAN, span: 2 * FAN, back };
}

const directionOf = (angle: number) => Math.round(turnFrom(angle, 0) / DIRECTION) % DIRECTIONS;

/** Lay the map out Round: fills `out` with every node under the root, the root staying where it is. */
export function fanLayout(tree: Tree, out: MindLayout, root: ShapeElement, gaps: MindGaps): void {
  if (kidsOf(tree, root.id).length === 0) return;
  // A node's cluster depends only on the direction it is planned for: one plan per direction, made when first asked.
  const plans = new Map<string, Cluster>();
  const clusterOf = (node: ShapeElement, depth: number, direction: number): Cluster => {
    const key = `${node.id}:${direction}`;
    const known = plans.get(key);
    if (known) return known;
    const own = centredBox(ORIGIN, node.width, node.height);
    const kids = kidsOf(tree, node.id);
    let cluster: Cluster = {
      node,
      boxes: [own],
      lines: [],
      reach: farthest(own),
      bounds: own,
      children: [],
    };
    if (kids.length > 0) {
      const sector = sectorOf(depth, direction * DIRECTION);
      // The rings are searched with each child planned for the direction it is expected in, its share of the
      // sector; the last sweep plans each for the exact direction it is tried in.
      const planned = kids.map((k, i) =>
        clusterOf(
          k,
          depth + 1,
          directionOf(sector.start + (sector.span * (i + 0.5)) / kids.length),
        ),
      );
      const exact = (i: number, angle: number) =>
        clusterOf(kids[i]!, depth + 1, directionOf(angle));
      const placed = arrange(kids.length, (i) => planned[i]!, exact, own, sector, gaps);
      const boxes = [own, ...placed.flatMap((p) => p.boxes)];
      cluster = {
        node,
        boxes,
        lines: placed.flatMap((p) => [p.spoke, ...p.lines]),
        reach: Math.max(...boxes.map(farthest)),
        bounds: boundsOf(boxes),
        children: placed.map((p) => ({ cluster: p.cluster, at: p.at })),
      };
    }
    plans.set(key, cluster);
    return cluster;
  };
  const write = (cluster: Cluster, centreAt: MindPoint, depth: number) => {
    const n = cluster.node;
    out.set(n.id, { x: centreAt.x - n.width / 2, y: centreAt.y - n.height / 2 });
    for (const child of cluster.children) {
      const k = child.cluster.node;
      if (isPlaced(k)) {
        // Placed by hand: it keeps its place, and what is under it fans from there.
        const own = { x: k.x + k.width / 2, y: k.y + k.height / 2 };
        const direction = directionOf(Math.atan2(own.y - centreAt.y, own.x - centreAt.x));
        write(clusterOf(k, depth + 1, direction), own, depth + 1);
      } else
        write(child.cluster, { x: centreAt.x + child.at.x, y: centreAt.y + child.at.y }, depth + 1);
    }
  };
  write(clusterOf(root, 0, 0), centre(root), 0);
}
