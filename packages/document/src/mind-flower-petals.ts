// One flower of the Round layout (docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle"): a
// branch of the root at its centre and its children round it as petals, each a child and everything under it laid out
// as a Tree east of the branch and Leftward west of it, so a petal grows away from its centre. The petals fill rings
// round the branch in the order drawn, clockwise from the direction back to the root, which they leave clear for the
// line from the root. Pure geometry, relative to the branch's centre.

import { layoutBranch, type StackContext } from './mind-layout-stack';
import type { MindPoint } from './mind-layout-tree';
import type { MindGaps } from './mind-flow';
import {
  TAU,
  centredBox,
  crosses,
  farthest,
  middle,
  overlaps,
  pointAt,
  reachOf,
  spokeBetween,
  turnFrom,
  type Box,
  type Segment,
} from './mind-flower-geometry';
import type { ElementId, ShapeElement } from './index';

/** A child of a branch and everything under it, either way it can face. */
export type Petal = {
  head: ShapeElement;
  width: number;
  height: number;
  /** Every node of the petal, the head included, from the petal's top-left, facing east and west. */
  east: Map<ElementId, MindPoint>;
  west: Map<ElementId, MindPoint>;
};

/** A petal standing round its branch, and the line from the branch to its head. */
export type PetalAt = { petal: Petal; box: Box; east: boolean; head: Box; line: Segment };

/** A branch and its petals, relative to the branch's centre. */
export type Flower = {
  branch: ShapeElement;
  petals: PetalAt[];
  /** Every box of the flower, the branch's own first. */
  boxes: Box[];
  /** The lines from the branch to its petals' heads. */
  lines: Segment[];
  /** How far the flower reaches from the branch's centre. */
  reach: number;
};

/** The angular step petals are swept round a branch in, in radians. */
const PETAL_STEP = 0.02;
/** The most rings of petals round a branch. */
const MOST_RINGS = 3;
/** How many bisections find the smallest ring round a branch. */
const PETAL_SEARCHES = 10;
/** How near the smallest ring a search settles for, as a share of the ring. */
const PRECISION = 0.01;
/** How far apart a branch's petal rings stand, as a share of its largest petal's reach. */
const RING_STEP = 0.8;
/** The angle kept clear either side of the line back to the root: a flower placed a little off where it was planned
 *  still leaves the line clear, and its petals keep their order. */
const CORRIDOR = 0.2;
/** The directions a flower is planned for, round the turn: half a step between them is well inside the corridor. */
export const DIRECTIONS = 36;
export const DIRECTION = TAU / DIRECTIONS;

const ORIGIN: MindPoint = { x: 0, y: 0 };
/** How far clear of its branch's centre a head stands across, so rounding never leaves it level: the side it is read on
 *  is the side its petal faces. */
const SIDE_MARGIN = 2;

export function buildPetal(ctx: StackContext, head: ShapeElement): Petal {
  const sides = (['tree', 'leftward'] as const).map((flow) => {
    const laid = layoutBranch(ctx, head, flow);
    const { x0, y0, x1, y1 } = laid.box;
    return { pos: laid.pos, x0, y0, w: x1 - x0, h: y1 - y0 };
  });
  const width = Math.max(...sides.map((s) => s.w));
  const height = Math.max(...sides.map((s) => s.h));
  const offsets = (s: (typeof sides)[number], inset: number) =>
    new Map([...s.pos].map(([id, p]) => [id, { x: p.x - s.x0 + inset, y: p.y - s.y0 }]));
  return {
    head,
    width,
    height,
    east: offsets(sides[0]!, 0),
    // Facing west, the petal keeps its head at its inner (east) edge.
    west: offsets(sides[1]!, width - sides[1]!.w),
  };
}

const headOf = (p: Petal, box: Box, east: boolean): Box => {
  const at = (east ? p.east : p.west).get(p.head.id)!;
  return {
    x0: box.x0 + at.x,
    y0: box.y0 + at.y,
    x1: box.x0 + at.x + p.head.width,
    y1: box.y0 + at.y + p.head.height,
  };
};

type Ring = { inner: number; step: number; rings: number };

/**
 * The petals round a branch on `ring.rings` rings, in order, clockwise from `toRoot` (the direction back to the
 * root), or null when they do not fit the turn. Each takes the first angle, and the ring, where it clears the branch
 * and every petal, its line from the branch passes no box, the other lines pass it, and the corridor back to the
 * root stays clear.
 */
function petalsRound(
  branch: ShapeElement,
  petals: readonly Petal[],
  toRoot: number,
  ring: Ring,
  gaps: MindGaps,
): PetalAt[] | null {
  const own = centredBox(ORIGIN, branch.width, branch.height);
  // The line from the root comes in from about `toRoot`: the plan stands in for every direction within half a step.
  const corridor = [-DIRECTION / 2, 0, DIRECTION / 2].map((d) => pointAt(1e6, toRoot + d));
  const placed: PetalAt[] = [];
  let cursor = CORRIDOR;
  for (const petal of petals) {
    let done: PetalAt | null = null;
    for (let turn = cursor; turn <= TAU - CORRIDOR && !done; turn += PETAL_STEP) {
      const angle = toRoot + turn;
      for (let r = 0; r < ring.rings && !done; r++) {
        const box = centredBox(
          pointAt(ring.inner + r * ring.step, angle),
          petal.width,
          petal.height,
        );
        if (overlaps(box, own, gaps.child)) continue;
        if (corridor.some((c) => crosses(ORIGIN, c, box, gaps.sibling))) continue;
        if (placed.some((p) => overlaps(box, p.box, gaps.sibling))) continue;
        for (const east of Math.cos(angle) >= 0 ? [true, false] : [false, true]) {
          const head = headOf(petal, box, east);
          const hc = middle(head);
          // The head stands on the branch's side of its petal, so the petal grows away from the branch.
          if (east ? hc.x < SIDE_MARGIN : hc.x > -SIDE_MARGIN) continue;
          const t = turnFrom(Math.atan2(hc.y, hc.x), toRoot);
          if (t < cursor || t > TAU - CORRIDOR) continue;
          const line = spokeBetween(own, head);
          if (placed.some((p) => crosses(line.from, line.to, p.box, gaps.sibling / 2))) continue;
          if (placed.some((p) => crosses(p.line.from, p.line.to, box, gaps.sibling / 2))) continue;
          done = { petal, box, east, head, line };
          break;
        }
      }
    }
    if (!done) return null;
    placed.push(done);
    cursor = turnFrom(Math.atan2(middle(done.head).y, middle(done.head).x), toRoot);
  }
  return placed;
}

/** The flower of `branch`: its petals on the fewest, smallest rings that hold them, the corridor towards `toRoot`. */
export function flowerOf(
  branch: ShapeElement,
  petals: readonly Petal[],
  toRoot: number,
  gaps: MindGaps,
): Flower {
  const own = centredBox(ORIGIN, branch.width, branch.height);
  let best: PetalAt[] = [];
  let reach = farthest(own);
  if (petals.length > 0) {
    const deepest = Math.max(...petals.map(reachOf));
    let bestReach = Infinity;
    for (let rings = 1; rings <= MOST_RINGS && rings <= petals.length; rings++) {
      const step = deepest * RING_STEP + gaps.sibling;
      const first = reachOf(branch) + gaps.child + Math.min(...petals.map(reachOf));
      let lo = first;
      let hi = first;
      let found = petalsRound(branch, petals, toRoot, { inner: hi, step, rings }, gaps);
      for (let i = 0; !found && i < 20; i++) {
        lo = hi;
        hi = hi * 1.3 + 1;
        found = petalsRound(branch, petals, toRoot, { inner: hi, step, rings }, gaps);
      }
      if (!found) continue;
      for (let i = 0; i < PETAL_SEARCHES && hi - lo > hi * PRECISION; i++) {
        const mid = (lo + hi) / 2;
        const attempt = petalsRound(branch, petals, toRoot, { inner: mid, step, rings }, gaps);
        if (attempt) {
          hi = mid;
          found = attempt;
        } else lo = mid;
      }
      const extent = Math.max(...found.map((p) => farthest(p.box)));
      if (extent >= bestReach) break;
      bestReach = extent;
      best = found;
    }
    reach = Math.max(reach, bestReach);
  }
  return {
    branch,
    petals: best,
    boxes: [own, ...best.map((p) => p.box)],
    lines: best.map((p) => p.line),
    reach,
  };
}
