// The Round layout (docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle").
//
// One move, made at every level: a node's children FAN out round it, away from the line that comes in from its own
// parent, each child a cluster made the same way. The root's children use the whole turn; a branch's children (the
// root's grandchildren) the whole turn but the way back to the root; every deeper node's children fan to either side
// of the direction away from its parent. Round a node below the root, its children stand on one, two or three rings,
// inner and outer taking turns, so the line to an outer child runs between two inner ones and the clusters interlock;
// the rings are the smallest that hold them. The root’s own children stand in two ranks by their sizes
// (mind-fan-pack.ts). Nothing overlaps and no line passes a box but its own two ends.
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
  farthest,
  pointAt,
  boundsOf,
  turnFrom,
  type Box,
  type Segment,
} from './mind-flower-geometry';
import {
  DIRECTION,
  DIRECTIONS,
  ORIGIN,
  angleAt,
  fits,
  placedAt,
  roomIn,
  turnAt,
  type Cluster,
  type HubKind,
  type Placed,
  type Sector,
} from './mind-fan-fit';
import { keepRound, type DrawnBranch } from './mind-fan-keep';
import { packRound } from './mind-fan-pack';
import type { ElementId, ShapeElement } from './index';
import * as trig from './exact-trig';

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
/** The angle kept clear either side of the line coming in to a branch from the root. */
const CORRIDOR = 0.2;
/** How far either side of the direction away from its parent a deeper node's children fan, in radians. */
const FAN = 1.3;
/**
 * How a branch of the root fans its own children, by the place it takes: the angle kept clear either side of the
 * line coming in from the root (`corridor`), and either side of the direction away from the root (`open`).
 */
export const HUB_FANS: Record<HubKind, { corridor: number; open: number }> = {
  whole: { corridor: CORRIDOR, open: 0 },
  front: { corridor: CORRIDOR, open: 0 },
  back: { corridor: CORRIDOR, open: 0 },
};

/** How far the line from the root may swing about where it meets a branch and still be clear, in radians. */
const LINE_PLAY = 0.02;
/** A line swung by `angle` about the end it arrives at. */
const swung = (line: Segment, angle: number): Segment => {
  const dx = line.from.x - line.to.x;
  const dy = line.from.y - line.to.y;
  const cos = trig.cos(angle);
  const sin = trig.sin(angle);
  return {
    from: { x: line.to.x + dx * cos - dy * sin, y: line.to.y + dx * sin + dy * cos },
    to: line.to,
  };
};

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
    for (let turn = cursor; turn <= roomIn(sector) && !done; turn += step) {
      const angle = angleAt(sector, turn);
      const cluster = clusterAt(i, angle);
      for (let lift = 0; lift < LIFTS && !done; lift++) {
        const at = pointAt(ring + (lift * shape.step) / (2 * LIFTS), angle);
        if (!fits(cluster, at, own, sector.incoming, placed, gaps)) continue;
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
      const extent = Math.max(...found.map((p) => trig.hypot(p.at.x, p.at.y) + p.cluster.reach));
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
  const last = turnAt(sector, trig.atan2(placed.at(-1)!.at.y, placed.at(-1)!.at.x));
  const slack = Math.max(0, roomIn(sector) - last);
  return (
    sweep(count, exactAt, own, sector, shape, gaps, slack > FINEST_STEP ? slack / 2 : 0) ??
    sweep(count, exactAt, own, sector, shape, gaps) ??
    placed
  );
}

/** The sector a node's children fan through, from the direction its own parent's line comes in from. */
function sectorOf(depth: number, outward: number, kind: HubKind, line?: Segment): Sector {
  if (depth === 0) return { start: BUBBLE_SEAM, span: TAU, incoming: [] };
  const back = outward + Math.PI;
  // The line coming in comes from about `back`: every direction within half a plan's step, and the very line when
  // it is known, with a little play either side of it.
  const incoming = [-DIRECTION / 2, 0, DIRECTION / 2].map((d) => ({
    from: ORIGIN,
    to: pointAt(1e6, back + d),
  }));
  if (line) for (const play of [-LINE_PLAY, 0, LINE_PLAY]) incoming.push(swung(line, play));
  if (depth > 1) return { start: outward - FAN, span: 2 * FAN, incoming };
  const { corridor, open } = HUB_FANS[kind];
  const sector = { start: back + corridor, span: TAU - 2 * corridor, incoming };
  return open > 0 ? { ...sector, open: { at: Math.PI - corridor - open, span: 2 * open } } : sector;
}

const directionOf = (angle: number) => Math.round(turnFrom(angle, 0) / DIRECTION) % DIRECTIONS;

/** Lay the map out Round: fills `out` with every node under the root, the root staying where it is. */
export function fanLayout(
  tree: Tree,
  out: MindLayout,
  root: ShapeElement,
  gaps: MindGaps,
  // Whether the root's branches keep the places they are drawn in (growth on a tidy map), and the node that has no
  // place yet (the one Tab or Enter made); placed afresh when absent.
  keep?: { newId?: ElementId },
): void {
  if (kidsOf(tree, root.id).length === 0) return;
  // Where each of the root's branches is drawn, relative to the root's centre, and its children relative to it; none
  // for a node with no place yet, nor for a child placed by hand, whose place is not its flower's.
  const rootAt = centre(root);
  const from = (k: ShapeElement, at: MindPoint): MindPoint => ({
    x: k.x + k.width / 2 - at.x,
    y: k.y + k.height / 2 - at.y,
  });
  const drawnOf = (kids: readonly ShapeElement[]): (DrawnBranch | null)[] =>
    kids.map((k) => {
      if (k.id === keep?.newId) return null;
      const at = centre(k);
      return {
        at: from(k, rootAt),
        kids: kidsOf(tree, k.id).map((c) =>
          c.id === keep?.newId || isPlaced(c) ? null : from(c, at),
        ),
      };
    });
  // A branch of the root stands with its own box on whole pixels: its flower is then measured from the same frame
  // however often the map is laid out, and a laid-out map lays out again exactly where it is.
  const snapFor = (kids: readonly ShapeElement[]) => (i: number, at: MindPoint) => {
    const { width, height } = kids[i]!;
    return {
      x: Math.round(rootAt.x + at.x - width / 2) - rootAt.x + width / 2,
      y: Math.round(rootAt.y + at.y - height / 2) - rootAt.y + height / 2,
    };
  };
  // The root's branches: kept where they are drawn when growing a tidy map, else placed afresh in their two ranks
  // and then settled once by the same keeping, so the next growth finds each exactly where it stands.
  const rootBranches = (
    kids: readonly ShapeElement[],
    exact: Parameters<typeof keepRound>[1],
    own: Box,
  ): Placed[] | null => {
    const snap = snapFor(kids);
    const kept = keep ? keepRound(kids.length, exact, own, gaps, drawnOf(kids), snap) : null;
    if (kept) return kept;
    const packed = packRound(kids.length, exact, own, gaps);
    if (!packed) return null;
    const drawn = packed.map((p, i) => ({
      at: snap(i, p.at),
      kids: p.cluster.children.map((c) => c.at),
    }));
    return keepRound(kids.length, exact, own, gaps, drawn, snap) ?? packed;
  };
  // A node's cluster depends only on the direction it is planned for: one plan per direction, made when first asked.
  const plans = new Map<string, Cluster>();
  const clusterOf = (
    node: ShapeElement,
    depth: number,
    direction: number,
    kind: HubKind = 'whole',
    line?: Segment,
  ): Cluster => {
    const along = line
      ? [line.from.x, line.from.y, line.to.x, line.to.y].map(Math.round).join(',')
      : '';
    const key = `${node.id}:${direction}:${kind}:${along}`;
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
      const sector = sectorOf(depth, direction * DIRECTION, kind, line);
      const exact = (i: number, angle: number, as: HubKind = 'whole', along?: Segment) =>
        clusterOf(kids[i]!, depth + 1, directionOf(angle), as, along);
      // The rings are searched with each child planned for the direction it is expected in, its share of the
      // sector; the last sweep plans each for the exact direction it is tried in.
      const share = roomIn(sector) / kids.length;
      const expected = (i: number) => exact(i, angleAt(sector, share * (i + 0.5)));
      // The root's children stand in two ranks by their sizes; every other node's stand on rings.
      const placed =
        (depth === 0 ? rootBranches(kids, exact, own) : null) ??
        arrange(kids.length, expected, exact, own, sector, gaps);
      const boxes = [own, ...placed.flatMap((p) => p.boxes)];
      cluster = {
        node,
        boxes,
        lines: placed.flatMap((p) => [...p.spokes, ...p.lines]),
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
        const direction = directionOf(trig.atan2(own.y - centreAt.y, own.x - centreAt.x));
        write(clusterOf(k, depth + 1, direction), own, depth + 1);
      } else
        write(child.cluster, { x: centreAt.x + child.at.x, y: centreAt.y + child.at.y }, depth + 1);
    }
  };
  write(clusterOf(root, 0, 0), centre(root), 0);
}
