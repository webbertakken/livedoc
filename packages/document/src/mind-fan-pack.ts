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
import { TAU, farthest, type Box, type Segment } from './mind-flower-geometry';

/** How far a branch may stand from the direction it was planned for, in radians: less than the corridor kept for
 *  its line, so its children still read in the order they were drawn. */
const KEEP = 0.15;
/** How often the front branches are planned again for the directions they come to stand in. */
const ROUNDS = 4;
/** How near the seam on the west side comes to halving the turn between the last branch and the first. */
const NEAR_SEAM = 0.02;
/** How much further a seam is opened each time the back branch behind it finds no line through, in radians, and
 *  the most it is opened by. */
const OPENING = 0.01;
const MOST_OPENED = 0.12;

const wrap = (turn: number) => turn - Math.round(turn / TAU) * TAU;
const planned = (angle: number) => Math.round(angle / DIRECTION) * DIRECTION;
const lengthOf = (p: MindPoint) => Math.hypot(p.x, p.y);

/** Whether the line from the root to `one` stays outside the outline of `other`, and the other's outside its. */
const linesClear = (one: Stood, other: Stood) =>
  !crossesHull(one.placed.spoke.from, one.placed.spoke.to, other.hull, other.placed.at) &&
  !crossesHull(other.placed.spoke.from, other.placed.spoke.to, one.hull, one.placed.at);

/**
 * The root's branches in two ranks, or null when the exact checks refuse every such placement. `clusterFor` plans a
 * branch for the direction it stands in and the kind of place it takes, and for the very line from the root when
 * that is given, in the branch's own frame.
 */
export function packRound(
  count: number,
  clusterFor: (index: number, angle: number, kind: HubKind, line?: Segment) => Cluster,
  own: Box,
  gaps: MindGaps,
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
  /** How a cluster stands at `at` among `others`, or null when a box, a line or an outline is in the way. */
  const takes = (cluster: Cluster, at: MindPoint, others: readonly Stood[]): Stood | null => {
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
    // The direction of the seam after front branch `f`, where a back branch behind it comes to stand.
    const seamAfter = ({ clearing, turns: stoodIn }: Tiling, f: number) => {
      const next = (f + 1) % fronts.length;
      const hull = hullOf(clusterOf(f));
      const after = hullOf(clusterOf(next));
      const from = stoodIn[f]!;
      const to = stoodIn[next]! + (next === 0 ? TAU : 0);
      const open = from + spanFrom(hull, standingAt(hull, clearing, from), ORIGIN, from).to;
      const shut = to + spanFrom(after, standingAt(after, clearing, to), ORIGIN, to).from;
      return (open + shut) / 2;
    };
    let start = BUBBLE_SEAM + turns[fronts[0]!]!;

    /** The front branches round their clearing, each planned for where it stands, the seams `opened` as given. */
    const tiled = (opened: readonly number[]): Tiling | null => {
      for (let round = 0; ; round++) {
        const tiling = tile(
          fronts.map((_, f) => hullOf(clusterOf(f))),
          least,
          start,
          eyes,
          opened,
        );
        const stoodIn = tiling.turns;
        // The seam on the west side halves the turn between the last branch and the first.
        const wraps = seamAfter(tiling, fronts.length - 1);
        const first = behind[0] ? wraps - TAU : stoodIn[0]!;
        const last = behind[count - 1] ? wraps : stoodIn.at(-1)!;
        const lead = (2 * BUBBLE_SEAM + TAU - last - first) / 2;
        let settled = true;
        for (let f = 0; f < fronts.length; f++) {
          const cluster = clusterOf(f);
          const at = standingAt(hullOf(cluster), tiling.clearing, stoodIn[f]!);
          const inPlace = Math.abs(wrap(stoodIn[f]! - directions[f]!)) <= KEEP;
          if (inPlace && fits(cluster, at, own, [], [], gaps)) continue;
          settled = false;
          if (inPlace)
            lines[f] = shiftLine(placedAt(cluster, at, own).spoke, { x: -at.x, y: -at.y });
        }
        const lastRound = round === ROUNDS - 1;
        if (settled && (Math.abs(lead) <= NEAR_SEAM || lastRound)) return tiling;
        if (lastRound) return null;
        start += lead;
        for (let f = 0; f < fronts.length; f++) {
          if (planned(stoodIn[f]! + lead) !== directions[f]) lines[f] = undefined;
          directions[f] = planned(stoodIn[f]! + lead);
        }
      }
    };

    const opened = fronts.map(() => 0);
    for (;;) {
      const tiling = tiled(opened);
      if (!tiling) return null;
      const stood: (Stood | null)[] = Array.from({ length: count }, () => null);
      const standing = () => stood.filter((s) => s !== null);
      for (let f = 0; f < fronts.length; f++) {
        const cluster = clusterOf(f);
        const hull = hullOf(cluster);
        // On the clearing, or as little beyond it as its own line needs.
        for (let out = 0; out <= cluster.reach && !stood[fronts[f]!]; out += NOTCH_STEP) {
          const at = standingAt(hull, tiling.clearing + out, tiling.turns[f]!);
          stood[fronts[f]!] = takes(cluster, at, standing());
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
          (at, line) => takes(clusterFor(i, Math.atan2(at.y, at.x), 'back', line), at, others),
        );
        if (!stood[i]) stuck = fronts.indexOf((i + count - 1) % count);
      }
      if (stuck < 0) return stood.map((s) => s!.placed);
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
