// A back branch's place in a Round map: the notch behind the seam between two front branches
// (docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle").
//
// The line from the root to a back branch runs through the seam, the turn its two front neighbours leave between
// their shadows. A connector leaves the middle of one of the root's faces and arrives at the middle of one of the
// branch's own, so the seam is read from that face, the line is drawn from it, and the branch slides out along the
// line to the first place where it stands. Pure geometry.

import type { MindPoint } from './mind-layout-tree';
import { spanFrom } from './mind-fan-body';
import type { Placed } from './mind-fan-fit';
import { shift, spokeBetween, turnFrom, type Box, type Segment } from './mind-flower-geometry';
import * as trig from './exact-trig';

/** A branch where it stands, with the outline round it. */
export type Stood = { placed: Placed; hull: MindPoint[] };

/** How finely a branch slides out along its line, in pixels, before it settles to a pixel. */
export const NOTCH_STEP = 8;
/** How long a line that only needs a direction is drawn, in pixels. */
const FAR = 1e6;
/** The narrowest seam that has more than a middle to pass through, in radians. */
const NARROW = 1e-4;
/** Where in a seam a line is tried: through its middle first, then along either side. */
const PARTS = [0.5, 0, 1] as const;

const lengthOf = (p: MindPoint) => trig.hypot(p.x, p.y);
const angleOf = (p: MindPoint) => trig.atan2(p.y, p.x);
const same = (a: MindPoint, b: MindPoint) => trig.hypot(a.x - b.x, a.y - b.y) < 1e-6;

/**
 * The nearest place behind the seam between `before` and `after` for a branch whose own box is `box`, between
 * `near` and `far` from the root, or null when it stands nowhere there. `standAt` plans the branch for the place and
 * the line to it, given in the branch's own frame, and answers how it stands there, or null when it does not.
 */
export function notchFor(
  before: Stood,
  after: Stood,
  box: Box,
  own: Box,
  faces: readonly MindPoint[],
  [near, far]: readonly [number, number],
  standAt: (at: MindPoint, line: Segment) => Stood | null,
): Stood | null {
  const from = angleOf(before.placed.at);
  const to = from + turnFrom(angleOf(after.placed.at), from);
  const arrivals = [
    { x: box.x0, y: 0 },
    { x: box.x1, y: 0 },
    { x: 0, y: box.y0 },
    { x: 0, y: box.y1 },
  ];
  for (const part of PARTS) {
    let best: Stood | null = null;
    for (const face of faces) {
      const open = from + spanFrom(before.hull, before.placed.at, face, from).to;
      const shut = to + spanFrom(after.hull, after.placed.at, face, to).from;
      if (shut < open || (part !== 0.5 && shut - open < NARROW)) continue;
      const through = open + (shut - open) * part;
      const along = { x: trig.cos(through), y: trig.sin(through) };
      for (const arrival of arrivals) {
        const standing = (out: number): Stood | null => {
          const at = {
            x: face.x + out * along.x - arrival.x,
            y: face.y + out * along.y - arrival.y,
          };
          // The line as it is drawn has to be the one through the seam: from this face, to that one.
          const spoke = spokeBetween(own, shift(box, at));
          if (
            !same(spoke.from, face) ||
            !same(spoke.to, { x: at.x + arrival.x, y: at.y + arrival.y })
          )
            return null;
          // Planned for that very line, which runs the same way wherever along it the branch stands.
          const line = {
            from: { x: arrival.x - FAR * along.x, y: arrival.y - FAR * along.y },
            to: arrival,
          };
          return standAt(at, line);
        };
        for (let out = near; out <= far; out += NOTCH_STEP) {
          let found = standing(out);
          if (!found) continue;
          // Settled to a pixel: as near as it still stands.
          for (let back = NOTCH_STEP / 2; back >= 1; back /= 2) {
            const nearer = standing(out - back);
            if (!nearer) continue;
            found = nearer;
            out -= back;
          }
          if (!best || lengthOf(found.placed.at) < lengthOf(best.placed.at)) best = found;
          break;
        }
      }
    }
    if (best) return best;
  }
  return null;
}
