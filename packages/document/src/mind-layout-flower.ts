// The Round layout (docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle").
//
// A map of small flowers round the root. Each branch of the root is the centre of a FLOWER, its children round it as
// petals (mind-flower-petals.ts). The flowers stand round the root in the order drawn, clockwise from the seam, on one,
// two or three rings: inner and outer flowers take turns, so the line from the root to an outer flower runs through
// the gap between two inner ones. The rings are the smallest that hold the flowers, so the ideas fill the circle, not
// the lines. Nothing overlaps and no line passes a box but its own two ends.
//
// Pure geometry over the tree. Deterministic and a fixed point: the branches read clockwise round the root from the
// seam and their children clockwise round them from the root's direction (mind-order.ts), the orders they are
// placed in; the caller rounds every coordinate.

import { stackMindBranch, type StackContext } from './mind-layout-stack';
import { DIRECTION, DIRECTIONS, buildPetal, flowerOf, type Flower } from './mind-flower-petals';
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
  shift,
  spokeBetween,
  turnFrom,
  type Box,
  type Segment,
} from './mind-flower-geometry';
import type { ElementId, ShapeElement } from './index';

/** A flower standing with its branch at `at`: its boxes and lines where they stand, and the line from the root. */
type FlowerAt = { flower: Flower; at: MindPoint; spoke: Segment; boxes: Box[]; lines: Segment[] };

/** The angular step the flowers are swept round the root in, in radians. */
const FLOWER_STEP = 0.008;
/** The most rings of flowers round the root, and how far apart they may stand, as shares of the largest flower's
 *  reach. */
const MOST_FLOWER_RINGS = 3;
const RING_SHARES = [1, 1.5] as const;
/** How many places a flower tries between its ring and half a step beyond it. */
const LIFTS = 2;
/** How many bisections find the smallest inner ring of flowers. */
const FLOWER_SEARCHES = 12;
/** How near the smallest ring a search settles for, as a share of the ring. */
const PRECISION = 0.01;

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

/** Whether `flower` standing with its branch at `at` clears the root, the flowers placed and their lines. */
function clears(
  flower: Flower,
  at: MindPoint,
  placed: readonly FlowerAt[],
  rootBox: Box,
  gaps: MindGaps,
) {
  const clear = gaps.sibling / 2;
  const boxes = flower.boxes.map((b) => shift(b, at));
  if (boxes.some((b) => overlaps(b, rootBox, gaps.child))) return false;
  // The line from the root to the branch passes none of the flower's own petals.
  const spoke = spokeBetween(rootBox, boxes[0]!);
  if (boxes.slice(1).some((b) => crosses(spoke.from, spoke.to, b, clear))) return false;
  let lines: Segment[] | null = null;
  for (const p of placed) {
    // Each test runs only where the discs the two flowers fill could meet.
    const margin = gaps.child;
    if (distanceToSegment(at, p.spoke.from, p.spoke.to) < flower.reach + margin) {
      if (boxes.some((b) => crosses(p.spoke.from, p.spoke.to, b, clear))) return false;
    }
    if (distanceToSegment(p.at, spoke.from, spoke.to) < p.flower.reach + margin) {
      if (p.boxes.some((b) => crosses(spoke.from, spoke.to, b, clear))) return false;
    }
    if (Math.hypot(p.at.x - at.x, p.at.y - at.y) > p.flower.reach + flower.reach + margin) continue;
    const theirs = p.boxes;
    if (boxes.some((b) => theirs.some((t) => overlaps(b, t, gaps.sibling)))) return false;
    if (p.lines.some((l) => boxes.some((b) => crosses(l.from, l.to, b, clear)))) return false;
    lines ??= flower.lines.map((l) => shiftLine(l, at));
    if (lines.some((l) => theirs.some((b) => crosses(l.from, l.to, b, clear)))) return false;
  }
  return true;
}

type FlowerRings = { inner: number; step: number; rings: number };

/**
 * The flowers round the root in order, clockwise from the seam, flower i on ring i mod `rings`, so the outer flowers
 * stand in the gaps the inner ones leave and their lines from the root run through those gaps. Each stands at the
 * first angle where it fits, on its ring or up to half a step beyond it. Null when they do not fit the turn.
 */
function flowersRound(
  count: number,
  flowerAt: (index: number, angle: number) => Flower,
  rootBox: Box,
  gaps: MindGaps,
  shape: FlowerRings,
  start = 0,
): FlowerAt[] | null {
  const placed: FlowerAt[] = [];
  let cursor = start;
  for (let i = 0; i < count; i++) {
    const ring = shape.inner + (i % shape.rings) * shape.step;
    let done: FlowerAt | null = null;
    for (let turn = cursor; turn < TAU && !done; turn += FLOWER_STEP) {
      const angle = BUBBLE_SEAM + turn;
      const flower = flowerAt(i, angle);
      for (let lift = 0; lift < LIFTS && !done; lift++) {
        const at = pointAt(ring + (lift * shape.step) / (2 * LIFTS), angle);
        if (clears(flower, at, placed, rootBox, gaps)) {
          const boxes = flower.boxes.map((b) => shift(b, at));
          const lines = flower.lines.map((l) => shiftLine(l, at));
          done = { flower, at, spoke: spokeBetween(rootBox, boxes[0]!), boxes, lines };
        }
      }
    }
    if (!done) return null;
    placed.push(done);
    cursor = turnFrom(Math.atan2(done.at.y, done.at.x), BUBBLE_SEAM) + FLOWER_STEP;
  }
  return placed;
}

/** The flowers on the fewest, smallest rings that hold them: the inner ring as small as it can be, by bisection. */
function flowersOnRings(
  count: number,
  flowerAt: (index: number, angle: number) => Flower,
  reaches: readonly number[],
  rootBox: Box,
  gaps: MindGaps,
): FlowerAt[] {
  const biggest = Math.max(...reaches);
  const first = farthest(rootBox) + gaps.child + biggest;
  let best: { placed: FlowerAt[]; extent: number; rings: number; step: number } | null = null;
  for (let rings = 1; rings <= MOST_FLOWER_RINGS && rings <= count; rings++) {
    for (const share of RING_SHARES) {
      const step = biggest * share;
      const shapeAt = (inner: number): FlowerRings => ({ inner, step, rings });
      let lo = first;
      let hi = first;
      let found = flowersRound(count, flowerAt, rootBox, gaps, shapeAt(hi));
      for (let i = 0; !found && i < 24; i++) {
        lo = hi;
        hi = hi * 1.25 + 1;
        found = flowersRound(count, flowerAt, rootBox, gaps, shapeAt(hi));
      }
      if (!found) continue;
      for (let i = 0; i < FLOWER_SEARCHES && hi - lo > hi * PRECISION; i++) {
        const mid = (lo + hi) / 2;
        const attempt = flowersRound(count, flowerAt, rootBox, gaps, shapeAt(mid));
        if (attempt) {
          hi = mid;
          found = attempt;
        } else lo = mid;
      }
      const extent = Math.max(...found.map((p) => Math.hypot(p.at.x, p.at.y) + p.flower.reach));
      if (!best || extent < best.extent) best = { placed: found, extent, rings, step };
    }
    // One ring more than the best so far only spreads the flowers thinner.
    if (best && best.rings < rings) break;
  }
  // The turn left over shared out before the first flower and after the last, so the flowers stand balanced round
  // the root: a lone first branch points east, as in a bubble map.
  const { placed, rings, step } = best!;
  const last = turnFrom(Math.atan2(placed.at(-1)!.at.y, placed.at(-1)!.at.x), BUBBLE_SEAM);
  const inner = Math.min(...placed.map((p) => Math.hypot(p.at.x, p.at.y)));
  const balanced = flowersRound(
    count,
    flowerAt,
    rootBox,
    gaps,
    { inner, step, rings },
    (TAU - last) / 2,
  );
  return balanced ?? placed;
}

/** Lay the map out Round: fills `out` with every node under the root, the root staying where it is. */
export function flowerLayout(
  tree: Tree,
  out: MindLayout,
  root: ShapeElement,
  gaps: MindGaps,
  ctx: Pick<StackContext, 'sideOf'>,
): void {
  const branches = kidsOf(tree, root.id);
  if (branches.length === 0) return;
  const stack: StackContext = { ...ctx, tree: plain(tree), gaps };
  const petals = branches.map((b) => kidsOf(stack.tree, b.id).map((k) => buildPetal(stack, k)));
  const rootBox = centredBox(ORIGIN, root.width, root.height);
  // Each flower is planned for the direction it is tried in, its corridor pointing back to the root: one plan per
  // direction, made the first time it is asked for.
  const plans = branches.map(() => new Map<number, Flower>());
  const flowerAt = (index: number, angle: number) => {
    const direction = Math.round(turnFrom(angle, 0) / DIRECTION) % DIRECTIONS;
    let plan = plans[index]!.get(direction);
    if (!plan) {
      plan = flowerOf(branches[index]!, petals[index]!, direction * DIRECTION + Math.PI, gaps);
      plans[index]!.set(direction, plan);
    }
    return plan;
  };
  const reaches = branches.map((_, i) => flowerAt(i, BUBBLE_SEAM).reach);
  const placed = flowersOnRings(branches.length, flowerAt, reaches, rootBox, gaps);
  const origin = centre(root);
  const eastOf = new Map<ElementId, boolean>();
  for (const { flower, at } of placed) {
    const own = shift(flower.boxes[0]!, at);
    out.set(flower.branch.id, { x: origin.x + own.x0, y: origin.y + own.y0 });
    for (const p of flower.petals) {
      for (const [id, o] of p.east ? p.petal.east : p.petal.west) {
        eastOf.set(id, p.east);
        out.set(id, { x: origin.x + at.x + p.box.x0 + o.x, y: origin.y + at.y + p.box.y0 + o.y });
      }
    }
  }
  keepPlaced(tree, out, root, { ...ctx, tree, gaps }, eastOf);
}

// A node in a Round map grows by where it stands, never by a direction of its own, and a node placed by hand is laid
// out in its slot first and put back where it was after: the petals are laid out from nodes holding neither.
function plain(tree: Tree): Tree {
  const out: Tree = new Map();
  for (const [id, kids] of tree) {
    out.set(
      id,
      kids.map((k) => {
        const { mindPlaced: _placed, mindFlow: _flow, ...rest } = k;
        return rest;
      }),
    );
  }
  return out;
}

// A node placed by hand keeps its own position, and what is under it is laid out from there the way its petal grows.
// The layout has still left its slot for it. A branch of the root keeps its flower in its slot.
function keepPlaced(
  tree: Tree,
  out: MindLayout,
  root: ShapeElement,
  ctx: StackContext,
  eastOf: ReadonlyMap<ElementId, boolean>,
): void {
  const settled = new Set<ElementId>();
  const settle = (id: ElementId) => {
    for (const c of kidsOf(tree, id)) {
      settled.add(c.id);
      settle(c.id);
    }
  };
  for (const kids of tree.values()) {
    for (const k of kids) {
      if (settled.has(k.id) || !isPlaced(k)) continue;
      out.set(k.id, { x: k.x, y: k.y });
      if (k.mindParentId === root.id) continue;
      stackMindBranch(ctx, out, k, eastOf.get(k.id) === false ? 'leftward' : 'tree');
      settle(k.id);
    }
  }
}
