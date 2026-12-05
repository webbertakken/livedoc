// The root's children packed round it in a Round layout (docs/specs/009-elements/mind-node.md "Round: a map that
// reads as a circle"). Not on rings: each child, in the order drawn, clockwise from the seam, stands as near the root
// as the children before it allow, somewhere in a window of the turn just ahead of the last one. So some stand close
// and some far, each in the room the others leave, and the clusters interlock. All of them stand inside one outer
// circle, the smallest that holds them. Pure geometry.

import { fits, placedAt, type Cluster, type Placed, type Sector } from './mind-fan-fit';
import type { MindGaps } from './mind-flow';
import { farthest, pointAt, type Box } from './mind-flower-geometry';

/** The angular step a child's place is looked for in, and how far out from the root, in pixels, per step. */
const ANGLE_STEP = 0.02;
const RADIUS_STEP = 32;
/** How much more than its fair share of the turn still ahead a child may look along for a nearer place. */
const WINDOW = 1.6;
/** How much a place further round the turn costs against one nearer the root: the radius of the outer circle per
 *  radian, as a share. Without it the first children would take the nearest places however much turn they use. */
const TURN_COST = 0.35;
/** How wide, in fair shares of the turn, the shadow a child casts from the root may be either side of it. */
const SHADOW = process.env.BEHIND === '1' ? 100 : 1;
/** How many bisections find the smallest outer circle, and how near it they settle, as a share of the circle. */
const SEARCHES = 12;
const PRECISION = 0.015;

/**
 * The children packed round the root inside the circle `outer`, or null when they do not fit: each where it costs
 * least, its distance from the root plus the turn it uses, within its window of the turn ahead.
 */
function packWithin(
  count: number,
  clusterAt: (index: number, angle: number) => Cluster,
  own: Box,
  sector: Sector,
  gaps: MindGaps,
  outer: number,
): Placed[] | null {
  const placed: Placed[] = [];
  const nearest = farthest(own) + gaps.child;
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const window = ((sector.span - cursor) / (count - i)) * WINDOW;
    let best: { placed: Placed; cost: number; turn: number } | null = null;
    for (let turn = cursor; turn <= Math.min(sector.span, cursor + window); turn += ANGLE_STEP) {
      const angle = sector.start + turn;
      const cluster = clusterAt(i, angle);
      const farthestAllowed = outer - cluster.reach;
      // Seen from the root, a child hides the turn either side of it out to its reach: no closer than keeps that
      // shadow within its fair share, so a small child may stand near the root and a big one stands further out.
      const shadowed =
        cluster.reach / Math.sin(Math.min(Math.PI / 2, (SHADOW * sector.span) / count));
      for (
        let r = Math.max(nearest + cluster.boxes[0]!.y1, shadowed);
        r <= farthestAllowed;
        r += RADIUS_STEP
      ) {
        const cost = r + (turn - cursor) * outer * TURN_COST;
        // Further out at this angle only costs more.
        if (best && cost >= best.cost) break;
        const at = pointAt(r, angle);
        if (!fits(cluster, at, own, sector.back, placed, gaps)) continue;
        best = { placed: placedAt(cluster, at, own), cost, turn };
        break;
      }
    }
    if (!best) return null;
    placed.push(best.placed);
    cursor = best.turn + ANGLE_STEP;
  }
  return placed;
}

/**
 * The children packed round the root in the smallest outer circle that holds them, found with each child planned for
 * the direction it is expected in, then packed once more with each planned for the exact direction it is tried in.
 */
export function packRound(
  count: number,
  plannedAt: (index: number) => Cluster,
  exactAt: (index: number, angle: number) => Cluster,
  own: Box,
  sector: Sector,
  gaps: MindGaps,
): Placed[] | null {
  const fixed = (i: number) => plannedAt(i);
  const reaches = Array.from({ length: count }, (_, i) => plannedAt(i).reach);
  let lo = farthest(own) + gaps.child + Math.max(...reaches);
  let hi = lo * 1.5;
  let found = packWithin(count, fixed, own, sector, gaps, hi);
  for (let i = 0; !found && i < 20; i++) {
    lo = hi;
    hi *= 1.3;
    found = packWithin(count, fixed, own, sector, gaps, hi);
  }
  if (!found) return null;
  for (let i = 0; i < SEARCHES && hi - lo > hi * PRECISION; i++) {
    const mid = (lo + hi) / 2;
    const attempt = packWithin(count, fixed, own, sector, gaps, mid);
    if (attempt) {
      hi = mid;
      found = attempt;
    } else lo = mid;
  }
  // The exact plans may need a little more room than the expected ones did.
  for (const grow of [1, 1.03, 1.08, 1.15]) {
    const exact = packWithin(count, exactAt, own, sector, gaps, hi * grow);
    if (exact) return exact;
  }
  return found;
}
