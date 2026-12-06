// The root's branches of a Round map as discs, and the two ranks they stand in
// (docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle").
//
// Seen from the root, a disc of reach p standing r away hides asin(p / r) of the turn either side of it: its shadow.
// FRONT branches stand round a clearing, a circle round the root each of them touches, their shadows side by side;
// the clearing is the smallest at which the shadows fit in one turn. A BACK branch stands behind the seam between
// two front shadows, so its line from the root runs between them, as near as it clears both. Which branches stand
// behind is the choice with the smallest circle round all of them.
//
// Pure numbers: turns are measured clockwise from the seam on the root's west side, in reading order.

import * as trig from './exact-trig';
const TAU = Math.PI * 2;

export type Ranks = {
  /** Whether each branch stands behind a seam. */
  behind: boolean[];
  /** The radius of the clearing the front branches stand round. */
  clearing: number;
  /** Where each branch stands: how far from the root, and the turn from the seam. */
  at: { distance: number; turn: number }[];
  /** The radius of the circle round the root that holds every disc. */
  outer: number;
};

/** Above this many branches not every choice is tried, which would take too long: one ring and the alternations
 *  are, and the best of them is then improved a branch at a time. */
const MOST_SEARCHED = 18;
/** How near two outer circles count as the same, as a share. */
const SAME = 1e-9;

/**
 * The radius of the clearing round which discs of `reaches` stand with their shadows side by side: the root of
 * sum 2·asin(p / (h + p)) = one turn, or `least` when the shadows leave turn over there. The sum falls and is
 * convex in h, so Newton's method from the left climbs to the root without passing it.
 */
export function clearingOf(reaches: readonly number[], least: number): number {
  let h = least;
  for (let i = 0; i < 60; i++) {
    let over = -Math.PI;
    let slope = 0;
    for (const p of reaches) {
      over += trig.asin(p / (h + p));
      slope -= p / ((h + p) * Math.sqrt(h * h + 2 * h * p));
    }
    if (over <= 1e-13) break;
    h -= over / slope;
  }
  return h;
}

/** How far out a disc of reach `p` stands to clear a front disc of reach `q`, `far` out, `off` round the turn. */
function behindOf(p: number, q: number, far: number, off: number): number {
  const across = far * trig.sin(off);
  if (across >= p + q) return 0;
  return far * trig.cos(off) + Math.sqrt((p + q) * (p + q) - across * across);
}

/**
 * The branches placed with the ones marked `behind` standing behind a seam and the rest in front. No two
 * neighbours may both stand behind. The outer circle is infinite when a back branch has no seam to stand behind.
 */
export function rank(reaches: readonly number[], least: number, behind: readonly boolean[]): Ranks {
  const count = reaches.length;
  const fronts = reaches.filter((_, i) => !behind[i]);
  const clearing = clearingOf(fronts, least);
  const shadow = (p: number) => trig.asin(p / (clearing + p));
  // The turn the shadows leave over, shared equally between the seams: half of each share either side of a front.
  const spare =
    Math.max(0, TAU - 2 * fronts.reduce((s, p) => s + shadow(p), 0)) / (2 * (fronts.length || 1));
  // Each front branch in the middle of its wedge; a back branch on the seam its front neighbours' wedges meet at.
  const wedge = reaches.map((p, i) => (behind[i] ? 0 : shadow(p) + spare));
  const turns: number[] = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    turns.push(cursor + wedge[i]!);
    cursor += 2 * wedge[i]!;
  }
  // The seam on the west side halves the turn between the last branch and the first.
  const lead = (turns[0]! + TAU - turns[count - 1]!) / 2 - turns[0]!;
  let outer = 0;
  const at = reaches.map((p, i) => {
    let distance = clearing + p;
    if (behind[i]) {
      const before = (i + count - 1) % count;
      const after = (i + 1) % count;
      const narrow = Math.min(wedge[before]!, wedge[after]!);
      distance = Math.max(
        least + p,
        behindOf(p, reaches[before]!, clearing + reaches[before]!, wedge[before]!),
        behindOf(p, reaches[after]!, clearing + reaches[after]!, wedge[after]!),
        // Its own shadow stays within the turn between its two front neighbours, so it meets nothing else.
        narrow >= Math.PI / 2 ? 0 : p / trig.sin(narrow),
      );
      if (count < 2 || behind[before] || behind[after]) distance = Infinity;
    }
    outer = Math.max(outer, distance + p);
    return { distance, turn: turns[i]! + lead };
  });
  return { behind: [...behind], clearing, at, outer };
}

/** Every way of standing some of `count` branches behind with no two of them neighbours, none behind first. */
function* choices(count: number): Generator<boolean[]> {
  const behind = Array.from({ length: count }, () => false);
  function* from(i: number): Generator<boolean[]> {
    if (i === count) {
      yield behind;
      return;
    }
    yield* from(i + 1);
    const besideOne = (i > 0 && behind[i - 1]) || (i === count - 1 && behind[0]);
    if (count > 1 && !besideOne) {
      behind[i] = true;
      yield* from(i + 1);
      behind[i] = false;
    }
  }
  yield* from(0);
}

/** One ring, and every second branch behind from each place the pattern can start. */
function* alternations(count: number): Generator<boolean[]> {
  yield Array.from({ length: count }, () => false);
  for (let start = 0; start < (count % 2 === 0 ? 2 : count); start++) {
    const behind = Array.from({ length: count }, () => false);
    for (let m = 0; m < Math.floor(count / 2); m++) behind[(start + 1 + 2 * m) % count] = true;
    yield behind;
  }
}

/**
 * The branches in their two ranks: of every way of choosing who stands behind, the one with the smallest outer
 * circle; the fewer behind when two are the same, then the first in reading order.
 */
export function ranksOf(reaches: readonly number[], least: number): Ranks {
  const count = reaches.length;
  let best: { ranks: Ranks; backs: number } | null = null;
  const tryOut = (behind: readonly boolean[]) => {
    const ranks = rank(reaches, least, behind);
    const backs = behind.filter(Boolean).length;
    const same =
      best !== null && Math.abs(ranks.outer - best.ranks.outer) <= best.ranks.outer * SAME;
    if (best && (same ? backs >= best.backs : ranks.outer >= best.ranks.outer)) return false;
    best = { ranks, backs };
    return true;
  };
  if (count <= MOST_SEARCHED) {
    for (const behind of choices(count)) tryOut(behind);
    return best!.ranks;
  }
  for (const behind of alternations(count)) tryOut(behind);
  // One branch at a time changes rank for as long as that makes the circle smaller.
  for (let moved = true; moved;) {
    moved = false;
    for (let i = 0; i < count; i++) {
      const behind: boolean[] = [...best!.ranks.behind];
      behind[i] = !behind[i];
      if (behind[i] && (behind[(i + count - 1) % count] || behind[(i + 1) % count])) continue;
      moved = tryOut(behind) || moved;
    }
  }
  return best!.ranks;
}
