// The root's branches of a Round map in their two ranks
// (docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle").
//
// Who stands behind is decided with every branch counted as a disc of its reach (mind-fan-shadow.ts). The real
// flowers then take their places by the same rules: the front branches round the smallest clearing their shadows
// fit round (mind-fan-tile.ts), each back branch on the line through the seam between its two front neighbours, as
// near the root as the exact checks allow (mind-fan-notch.ts). A line from the root so crosses no other branch's
// outline. Pure geometry.

import type { MindPoint } from './mind-layout-tree';
import type { MindGaps } from './mind-flow';
import { BUBBLE_SEAM } from './mind-order';
import { crossesHull, outlineOf, spanFrom } from './mind-fan-body';
import { DIRECTION, ORIGIN, fits, placedAt, shiftLine } from './mind-fan-fit';
import type { Cluster, HubKind, Placed } from './mind-fan-fit';
import { NOTCH_STEP, notchFor, type Stood } from './mind-fan-notch';
import { rank, ranksOf } from './mind-fan-shadow';
import { standingAt, tile, type Tiling } from './mind-fan-tile';
import { TAU, farthest, turnFrom, type Box, type Segment } from './mind-flower-geometry';
import * as trig from './exact-trig';

/** How far a branch may stand from the direction it was planned for, in radians: less than the corridor kept for
 *  its line, so its children still read in the order they were drawn. */
const KEEP = 0.15;
/** How often the front branches are planned again for the directions they come to stand in, and for how many of
 *  those rounds a branch may be planned for an earlier direction as well as a later one. */
const ROUNDS = 10;
const FREE_ROUNDS = 2;
/** How near the seam on the west side comes to halving the turn between the last branch and the first. */
const NEAR_SEAM = 0.01;
/** The least turn kept between two branches, and between a branch and the seam on the west side, in radians. */
const ORDER_PLAY = 0.002;
/** How much further a seam is opened each time the back branch behind it finds no line through, in radians, and
 *  the most it is opened by. */
const OPENING = 0.01;
const MOST_OPENED = 0.12;

const wrap = (turn: number) => turn - Math.round(turn / TAU) * TAU;
const planned = (angle: number) => Math.round(angle / DIRECTION) * DIRECTION;
const lengthOf = (p: MindPoint) => trig.hypot(p.x, p.y);

/** Whether the line from the root to `one` stays outside the outline of `other`, and the other's outside its. */
export const linesClear = (one: Stood, other: Stood) =>
  !one.placed.spokes.some((s) => crossesHull(s.from, s.to, other.hull, other.placed.at)) &&
  !other.placed.spokes.some((s) => crossesHull(s.from, s.to, one.hull, one.placed.at));

/**
 * The root's branches in two ranks, or null when the exact checks refuse every such placement. `clusterFor` plans a
 * branch for the direction it stands in and the kind of place it takes, and for the very line from the root when
 * that is given, in the branch's own frame. `snap` gives the place nearest a candidate where the branch's own box
 * stands on whole pixels: every candidate is checked where it will be drawn, so a fit to the pixel still holds once
 * drawn, and laying the drawn map out again keeps it (mind-fan-keep.ts).
 */
export function packRound(
  count: number,
  clusterFor: (index: number, angle: number, kind: HubKind, line?: Segment) => Cluster,
  own: Box,
  gaps: MindGaps,
  snap: (index: number, at: MindPoint) => MindPoint = (_, at) => at,
): Placed[] | null {
  // The root's circle and the gap round it: no outline comes nearer, so the root is outside every one.
  const least = farthest(own) + Math.SQRT2 * gaps.child;
  const faces = [
    { x: own.x1, y: 0 },
    { x: 0, y: own.y1 },
    { x: own.x0, y: 0 },
    { x: 0, y: own.y0 },
  ];
  const eyes = [ORIGIN, ...faces];
  const hulls = new Map<Cluster, MindPoint[]>();
  const hullOf = (cluster: Cluster) => {
    const known = hulls.get(cluster);
    if (known) return known;
    const hull = outlineOf(cluster.boxes, gaps.sibling / 2);
    hulls.set(cluster, hull);
    return hull;
  };
  /** How branch `index`'s cluster stands nearest `near` among `others`, or null when a box, a line or an outline is
   *  in the way. */
  const takes = (
    index: number,
    cluster: Cluster,
    near: MindPoint,
    others: readonly Stood[],
  ): Stood | null => {
    const at = snap(index, near);
    const placed = others.map((s) => s.placed);
    if (!fits(cluster, at, own, [], placed, gaps)) return null;
    const one = { placed: placedAt(cluster, at, own), hull: hullOf(cluster) };
    return others.every((other) => linesClear(one, other)) ? one : null;
  };

  /** The branches with those marked `behind` in the back rank, their directions expected at `turns`. */
  const stand = (behind: readonly boolean[], turns: readonly number[]): Placed[] | null => {
    const beside = (i: number) => behind[(i + count - 1) % count] || behind[(i + 1) % count];
    const kindOf = (i: number): HubKind => (behind[i] ? 'back' : beside(i) ? 'front' : 'whole');
    const fronts = Array.from({ length: count }, (_, i) => i).filter((i) => !behind[i]);
    const directions = fronts.map((i) => planned(BUBBLE_SEAM + turns[i]!));
    // A front branch is planned for its direction alone until its own line turns out to pass one of its children.
    const lines: (Segment | undefined)[] = fronts.map(() => undefined);
    const clusterOf = (f: number) =>
      clusterFor(fronts[f]!, directions[f]!, kindOf(fronts[f]!), lines[f]);
    // The first front branch starts where the discs put it, so a lone branch points east; the rest follow from it.
    let start = BUBBLE_SEAM + turns[fronts[0]!]!;
    /** How far the seam on the west side is from halving the turn between the last branch and the first. */
    const leadOf = ({ clearing, turns: stoodIn }: Tiling) => {
      // A back branch comes to stand on the seam its two front neighbours leave: here the one that wraps round.
      const hull = hullOf(clusterOf(fronts.length - 1));
      const first = hullOf(clusterOf(0));
      const from = stoodIn.at(-1)!;
      const to = stoodIn[0]! + TAU;
      const open = from + spanFrom(hull, standingAt(hull, clearing, from), ORIGIN, from).to;
      const shut = to + spanFrom(first, standingAt(first, clearing, to), ORIGIN, to).from;
      const seam = (open + shut) / 2;
      const firstAt = behind[0] ? seam - TAU : stoodIn[0]!;
      const lastAt = behind[count - 1] ? seam : from;
      return (2 * BUBBLE_SEAM + TAU - lastAt - firstAt) / 2;
    };

    /** The front branches round their clearing, each planned for where it stands, the seams `opened` as given. */
    const tiled = (opened: readonly number[]): Tiling | null => {
      for (let round = 0; round < ROUNDS; round++) {
        // After the first rounds a branch waits for the direction it was planned for sooner than be planned again
        // for an earlier one, so directions only move on and the rounds come to an end.
        const held = round >= FREE_ROUNDS;
        const tiling = tile(
          fronts.map((_, f) => hullOf(clusterOf(f))),
          least,
          start,
          eyes,
          opened,
          directions.map((direction) => (held ? direction - KEEP : -Infinity)),
        );
        let settled = true;
        for (let f = 0; f < fronts.length; f++) {
          const turn = tiling.turns[f]!;
          const cluster = clusterOf(f);
          const at = standingAt(hullOf(cluster), tiling.clearing, turn);
          const off = wrap(turn - directions[f]!);
          if (off > KEEP || (!held && off < -KEEP)) {
            // It came to stand too far from the direction it was planned for: planned again, for this one.
            directions[f] = planned(turn);
            lines[f] = undefined;
          } else if (!fits(cluster, at, own, [], [], gaps)) {
            // Its own line passes one of its children: planned again, for that very line.
            lines[f] = shiftLine(placedAt(cluster, at, own).spoke, { x: -at.x, y: -at.y });
          } else continue;
          settled = false;
        }
        if (settled) return tiling;
      }
      return null;
    };

    const opened = fronts.map(() => 0);
    for (;;) {
      let tiling = tiled(opened);
      // The seam on the west side halves the turn between the last branch and the first: turned once to that.
      const lead = tiling ? leadOf(tiling) : 0;
      if (Math.abs(lead) > NEAR_SEAM) {
        start += lead;
        for (let f = 0; f < fronts.length; f++) directions[f]! += lead;
        tiling = tiled(opened);
      }
      if (!tiling) return null;
      const stood: (Stood | null)[] = Array.from({ length: count }, () => null);
      const standing = () => stood.filter((s) => s !== null);
      for (let f = 0; f < fronts.length; f++) {
        const cluster = clusterOf(f);
        const hull = hullOf(cluster);
        // On the clearing, or as little beyond it as its own line needs.
        for (let out = 0; out <= cluster.reach && !stood[fronts[f]!]; out += NOTCH_STEP) {
          const at = standingAt(hull, tiling.clearing + out, tiling.turns[f]!);
          stood[fronts[f]!] = takes(fronts[f]!, cluster, at, standing());
        }
        if (!stood[fronts[f]!]) return null;
      }
      const outer = Math.max(
        ...standing().map((s) => lengthOf(s.placed.at) + s.placed.cluster.reach),
      );
      let stuck = -1;
      for (let i = 0; i < count && stuck < 0; i++) {
        if (!behind[i]) continue;
        const before = stood[(i + count - 1) % count];
        const after = stood[(i + 1) % count];
        if (!before || !after || before === after) return null;
        const whole = clusterFor(i, BUBBLE_SEAM + turns[i]!, 'back');
        const others = standing();
        stood[i] = notchFor(
          before,
          after,
          whole.boxes[0]!,
          own,
          faces,
          [tiling.clearing / 2, outer + 2 * whole.reach],
          (at, line) => takes(i, clusterFor(i, trig.atan2(at.y, at.x), 'back', line), at, others),
        );
        if (!stood[i]) stuck = fronts.indexOf((i + count - 1) % count);
      }
      if (stuck < 0) {
        // Read back clockwise from the seam they come in the order they were drawn, with room for rounding.
        const placed = stood.map((s) => s!.placed);
        const round = placed.map((p) => turnFrom(trig.atan2(p.at.y, p.at.x), BUBBLE_SEAM));
        const inOrder = round.every((turn, i) => turn - (round[i - 1] ?? 0) > ORDER_PLAY);
        return inOrder && TAU - round.at(-1)! > ORDER_PLAY ? placed : null;
      }
      // No line through that seam: it is opened a little further, and the front branches make room.
      opened[stuck]! += OPENING;
      if (opened[stuck]! > MOST_OPENED) return null;
    }
  };

  const reaches = Array.from(
    { length: count },
    (_, i) => clusterFor(i, BUBBLE_SEAM + ((i + 0.5) * TAU) / count, 'whole').reach,
  );
  const ranks = ranksOf(reaches, least);
  const turnsOf = (r: { at: { turn: number }[] }) => r.at.map((p) => p.turn);
  const ranked = stand(ranks.behind, turnsOf(ranks));
  if (ranked || !ranks.behind.some(Boolean)) return ranked;
  const none = reaches.map(() => false);
  return stand(none, turnsOf(rank(reaches, least, none)));
}
