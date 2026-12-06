// The root's branches of a Round map kept where they stand (docs/specs/009-elements/mind-node.md "Growth keeps the
// branches where they stand").
//
// Growth on a tidy map lays it out again, but the root's branches stay where they are drawn, the way a balanced map's
// branches keep their sides: only a flower that changed is laid out again round its branch. A branch whose flower no
// longer fits where it stands moves as little as fits, out along its own direction first, then to either side within
// its neighbours, so the branches still read clockwise from the seam. A new branch takes the nearest free place
// between the branches either side of it. When a branch has no place near where it stands, the caller places them all
// afresh (mind-fan-pack.ts). Pure geometry, relative to the root's centre.
//
// A branch keeps the flower it is drawn with: the plan, for the kind of place it took (in front, behind a seam, or
// whole) and for the direction it stands in or one either side, that puts its children where they are drawn. Placing
// afresh may hold a branch to the plan for the next direction sooner than plan it again (mind-fan-pack.ts), so the
// direction it stands in alone would lay out a different flower.

import type { MindPoint } from './mind-layout-tree';
import type { MindGaps } from './mind-flow';
import { BUBBLE_SEAM } from './mind-order';
import { outlineOf } from './mind-fan-body';
import {
  DIRECTION,
  fits,
  placedAt,
  shiftLine,
  type Cluster,
  type HubKind,
  type Placed,
} from './mind-fan-fit';
import { linesClear } from './mind-fan-pack';
import type { Stood } from './mind-fan-notch';
import { TAU, farthest, turnFrom, type Box, type Segment } from './mind-flower-geometry';
import * as trig from './exact-trig';

/** How far a branch moves per step, out along its direction or along its circle, in pixels (D718). */
const STEP = 8;
/** How far to either side of where it stands a branch may move along its circle, in radians (D718). */
const SLIDE = 0.2;
/** The least turn kept between two branches, in radians, so they read back in their order. */
const ORDER_PLAY = 0.002;
/** How far a child may be drawn from where a flower puts it and still be that flower's, in pixels: a box's rounding
 *  to whole pixels, on the child and on its branch (D719). */
const DRAWN_PLAY = 1;
/** A plan a drawn flower may have been made for: the kind of place its branch took, and how many planned directions
 *  on from the one it stands in. */
type Plan = { kind: HubKind; offset: number };
/** Every plan a drawn flower may have been made for, the likeliest first: for the direction its branch stands in,
 *  of every kind, then held to one either side (D719). */
const PLANS: readonly Plan[] = [0, 1, -1].flatMap((offset) =>
  (['whole', 'front', 'back'] as const).map((kind) => ({ kind, offset })),
);
/** The plan of a flower that changed, or of a new branch: whole, for the direction it stands in. */
const AFRESH: Plan = PLANS[0]!;

/** A branch of the root as drawn: its centre relative to the root's centre, and each child's centre relative to
 *  its own; null for a child with no place in its flower (new, or placed by hand). */
export type DrawnBranch = { at: MindPoint; kids: readonly (MindPoint | null)[] };

const turnOf = (p: MindPoint) => turnFrom(trig.atan2(p.y, p.x), BUBBLE_SEAM);
const lengthOf = (p: MindPoint) => trig.hypot(p.x, p.y);
const pointAt = (radius: number, turn: number): MindPoint => ({
  x: radius * trig.cos(BUBBLE_SEAM + turn),
  y: radius * trig.sin(BUBBLE_SEAM + turn),
});

/** Whether `cluster` puts each child where it is drawn. */
const drawnAs = (cluster: Cluster, kids: DrawnBranch['kids']) =>
  kids.every((kid, j) => {
    const planned = cluster.children[j]?.at;
    if (!kid) return true;
    return (
      !!planned &&
      Math.abs(planned.x - kid.x) <= DRAWN_PLAY &&
      Math.abs(planned.y - kid.y) <= DRAWN_PLAY
    );
  });

/**
 * The root's branches kept where they are drawn (`drawn`, or null for a branch with no place yet), each moved only
 * as far as it must; null when one has no place near where it stood.
 */
export function keepRound(
  count: number,
  clusterFor: (index: number, angle: number, kind: HubKind, line?: Segment) => Cluster,
  own: Box,
  gaps: MindGaps,
  drawn: readonly (DrawnBranch | null)[],
  // The place nearest `at` where the branch's own box stands on whole pixels, so its flower is measured from the
  // same frame every time it is laid out.
  snap: (index: number, at: MindPoint) => MindPoint,
): Placed[] | null {
  const least = farthest(own) + Math.SQRT2 * gaps.child;
  // A branch drawn on the root itself (a map not laid out yet) has no place to keep.
  if (drawn.some((d) => d && lengthOf(d.at) < least)) return null;
  const hulls = new Map<Cluster, MindPoint[]>();
  const hullOf = (cluster: Cluster) => {
    let hull = hulls.get(cluster);
    if (!hull) {
      hull = outlineOf(cluster.boxes, gaps.sibling / 2);
      hulls.set(cluster, hull);
    }
    return hull;
  };
  /** The flower of a branch standing at `at` by `plan`: for its direction alone, unless its own line then passes
   *  one of its children; then for that very line, as the branches placed afresh are (mind-fan-pack.ts). A
   *  neighbour in the way is no reason to plan it again. */
  const flowerAt = (index: number, at: MindPoint, { kind, offset }: Plan): Cluster => {
    const angle = trig.atan2(at.y, at.x) + offset * DIRECTION;
    const cluster = clusterFor(index, angle, kind);
    if (fits(cluster, at, own, [], [], gaps)) return cluster;
    const line = shiftLine(placedAt(cluster, at, own).spoke, { x: -at.x, y: -at.y });
    return clusterFor(index, angle, kind, line);
  };
  // The plan each drawn branch's flower was drawn with; a flower that changed matches none.
  const plans = drawn.map((d, i) => {
    if (!d) return AFRESH;
    const at = snap(i, d.at);
    return PLANS.find((plan) => drawnAs(flowerAt(i, at, plan), d.kids)) ?? AFRESH;
  });

  const stood: Stood[] = [];
  /** The branch standing at `near`, or null when a box, a line or an outline is in the way. */
  const takes = (index: number, near: MindPoint): Stood | null => {
    const at = snap(index, near);
    const placed = stood.map((s) => s.placed);
    const cluster = flowerAt(index, at, plans[index]!);
    if (!fits(cluster, at, own, [], placed, gaps)) return null;
    const one = { placed: placedAt(cluster, at, own), hull: hullOf(cluster) };
    return stood.every((other) => linesClear(one, other)) ? one : null;
  };
  // Each branch's turn must come after the last one's; the next drawn branch's bounds where a new one may go.
  const nextDrawn = (i: number) => {
    for (let j = i + 1; j < count; j++) if (drawn[j]) return turnOf(drawn[j]!.at);
    return TAU;
  };
  // First the drawn branches, in order, each where it stands or as near as fits; then each new one, between its
  // neighbours in the order if there is room, else at the nearest free place anywhere round the root, so no drawn
  // branch moves to make room for it. It then reads in the order where it stands.
  const at: (Stood | null)[] = drawn.map(() => null);
  for (let i = 0; i < count; i++) {
    const was = drawn[i];
    if (!was) continue;
    const last = stood.at(-1);
    const after = last ? turnOf(last.placed.at) + ORDER_PLAY : 0;
    const one = keep(i, was.at, after);
    if (!one) return null;
    stood.push(one);
    at[i] = one;
  }
  for (let i = 0; i < count; i++) {
    if (drawn[i]) continue;
    let before: Stood | null = null;
    for (let j = i - 1; j >= 0 && !before; j--) before = at[j]!;
    const from = before ? turnOf(before.placed.at) + ORDER_PLAY : 0;
    const one = find(i, from, nextDrawn(i) - ORDER_PLAY) ?? find(i, 0, TAU - ORDER_PLAY);
    if (!one) return null;
    stood.push(one);
    at[i] = one;
  }
  return at.map((s) => s!.placed);

  /** A drawn branch where it stands, else the nearest place that fits: out along its direction, then to its sides. */
  function keep(i: number, was: MindPoint, after: number): Stood | null {
    const radius = lengthOf(was);
    const turn = turnOf(was);
    const reach = flowerAt(i, snap(i, was), plans[i]!).reach;
    const slides = Math.floor((SLIDE * radius) / STEP);
    for (let out = 0; out <= reach; out += STEP) {
      for (let k = 0; k <= slides; k++) {
        for (const side of k === 0 ? [0] : [1, -1]) {
          const t = turn + (side * k * STEP) / radius;
          if (t < after || t >= TAU) continue;
          const one = takes(i, pointAt(radius + out, t));
          if (one) return one;
        }
      }
    }
    return null;
  }

  /** A new branch at the nearest free place between the branch before it and the next drawn one. */
  function find(i: number, from: number, to: number): Stood | null {
    if (to <= from) return null;
    const reach = clusterFor(i, BUBBLE_SEAM + (from + to) / 2, 'whole').reach;
    for (let radius = least + reach; radius <= least + 6 * reach; radius += STEP * 2) {
      const step = STEP / radius;
      // Nearest the middle of the gap first, so a new branch stands between its neighbours, not against one.
      const middle = (from + to) / 2;
      for (let k = 0; middle - k * step >= from || middle + k * step <= to; k++) {
        for (const t of k === 0 ? [middle] : [middle + k * step, middle - k * step]) {
          if (t < from || t > to) continue;
          const one = takes(i, pointAt(radius, t));
          if (one) return one;
        }
      }
    }
    return null;
  }
}
