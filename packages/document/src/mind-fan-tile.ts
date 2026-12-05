// The front branches of a Round map round their clearing
// (docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle").
//
// Each front branch touches the clearing, a circle round the root, and their shadows lie side by side: the clearing
// is the smallest at which they fit in one turn. A shadow is read from the branch's real outline, and from every
// place a line may leave the root (its centre and the middles of its four faces), the widest reading counting, so a
// line through a seam passes both branches wherever it starts. Turn left over is shared equally between the seams,
// and a seam may be opened further for the line of the back branch behind it. Pure geometry.

import type { MindPoint } from './mind-layout-tree';
import { nearReach, spanFrom } from './mind-fan-body';
import { TAU, pointAt } from './mind-flower-geometry';

/** The turn a seam is opened by, so a line through it touches neither side. */
const HAIR = 1e-6;
/** How near the clearing settles, in pixels, and a direction, in radians. */
const NEAR_CLEARING = 0.25;
const NEAR_TURN = 1e-7;

export type Tiling = {
  /** The radius of the clearing. */
  clearing: number;
  /** The turn left open at every seam. */
  spare: number;
  /** The direction each front branch stands in, rising from the first through less than a turn. */
  turns: number[];
};

/** Where an outline stands when it touches the clearing in direction `turn`. */
export const standingAt = (hull: readonly MindPoint[], clearing: number, turn: number) =>
  pointAt(clearing + nearReach(hull, turn), turn);

/**
 * Where a falling function passes nought between `above`, where it is positive, and `below`, where it is not: the
 * two ends once they are within `near` of each other (false position, the Illinois way, so neither end stalls).
 */
export function crossing(
  f: (x: number) => number,
  above: number,
  below: number,
  near: number,
): { above: number; below: number } {
  let fa = f(above);
  let fb = f(below);
  let stuck = 0;
  for (let i = 0; i < 60 && Math.abs(below - above) > near; i++) {
    let x = (above * fb - below * fa) / (fb - fa);
    if (!(Math.min(above, below) < x && x < Math.max(above, below))) x = (above + below) / 2;
    const fx = f(x);
    if (fx > 0) {
      above = x;
      fa = fx;
      if (stuck === 1) fb /= 2;
      stuck = 1;
    } else {
      below = x;
      fb = fx;
      if (stuck === -1) fa /= 2;
      stuck = -1;
    }
  }
  return { above, below };
}

/** The directions an outline's shadow ends at, one for each eye. */
const endsOf = (
  hull: readonly MindPoint[],
  clearing: number,
  turn: number,
  eyes: readonly MindPoint[],
) => {
  const at = standingAt(hull, clearing, turn);
  return eyes.map((eye) => turn + spanFrom(hull, at, eye, turn).to);
};

/** How much of an outline's shadow, standing in direction `turn`, starts before `ends` allow, by the worst eye. */
const lapOf = (
  hull: readonly MindPoint[],
  clearing: number,
  turn: number,
  eyes: readonly MindPoint[],
  ends: readonly number[],
) => {
  const at = standingAt(hull, clearing, turn);
  let lap = -Infinity;
  for (let e = 0; e < eyes.length; e++)
    lap = Math.max(lap, ends[e]! - (turn + spanFrom(hull, at, eyes[e]!, turn).from));
  return lap;
};

/**
 * The front branches laid round a clearing from `start`, each as soon after the one before as leaves `spare` turn
 * between their shadows, and what the seam is `opened` by, and none before the direction it may `notBefore`;
 * `over` is the turn then left between the last and the first, beyond those.
 */
function lay(
  hulls: readonly (readonly MindPoint[])[],
  clearing: number,
  spare: number,
  start: number,
  eyes: readonly MindPoint[],
  opened: readonly number[],
  notBefore: readonly number[],
): { turns: number[]; over: number } {
  const turns = [start];
  const endsAfter = (f: number) =>
    endsOf(hulls[f]!, clearing, turns[f]!, eyes).map((end) => end + spare + HAIR + opened[f]!);
  let ends = endsAfter(0);
  for (let f = 1; f < hulls.length; f++) {
    const hull = hulls[f]!;
    const from = turns[f - 1]!;
    const { below } = crossing(
      (turn) => lapOf(hull, clearing, turn, eyes, ends),
      from,
      from + Math.PI + spare,
      NEAR_TURN,
    );
    turns.push(Math.max(below, notBefore[f]!));
    ends = endsAfter(f);
  }
  return { turns, over: -lapOf(hulls[0]!, clearing, start + TAU, eyes, ends) };
}

/**
 * The front branches round the smallest clearing, no smaller than `least`, at which their shadows fit in one turn,
 * the first standing in direction `start`, the seam after each `opened` by that much, and none standing before the
 * direction it may `notBefore`.
 */
export function tile(
  hulls: readonly (readonly MindPoint[])[],
  least: number,
  start: number,
  eyes: readonly MindPoint[],
  opened: readonly number[],
  notBefore: readonly number[],
): Tiling {
  const layAt = (clearing: number, spare: number) =>
    lay(hulls, clearing, spare, start, eyes, opened, notBefore);
  const overAt = (clearing: number, spare: number) => layAt(clearing, spare).over;
  if (overAt(least, 0) >= 0) {
    // Every branch touches the root, and the turn left over is shared between the seams.
    const share = TAU / hulls.length;
    const { above } = crossing((spare) => overAt(least, spare), 0, share, NEAR_TURN);
    return { clearing: least, spare: above, turns: layAt(least, above).turns };
  }
  let wide = least * 2;
  for (let i = 0; i < 40 && overAt(wide, 0) < 0; i++) wide *= 1.6;
  const { below } = crossing((clearing) => -overAt(clearing, 0), least, wide, NEAR_CLEARING);
  return { clearing: below, spare: 0, turns: layAt(below, 0).turns };
}
