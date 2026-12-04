// The wedges of a Round map (docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle").
//
// A column is the rectangle a branch's descendants take. The columns of a map stand round its root, each with its
// farthest corner on one circle, and each in a wedge of its own: the angle between the lines from the root to the
// column's extreme corners. No wedge holds another column, so nothing a line from the root crosses is another
// column's box. The circle's radius is the smallest at which every wedge, with a gap between neighbours, fits into
// the full turn.
//
// Pure geometry over sizes: no elements, no ids. Coordinates are relative to the root's centre, y down, so angles
// grow clockwise on screen.

export const TAU = Math.PI * 2;

/** What a column asks of the circle. */
export type Column = {
  width: number;
  height: number;
  /**
   * The box that stands on the ring and joins the column to the root, when there is one. It stands in the column's
   * wedge, so the wedge is at least as wide as the box is at the ring, and wholly on the column's side of the root's
   * vertical axis.
   */
  hub?: { width: number; height: number };
};

/**
 * Where a column stands: its top-left, the side it grows to (east of the root's centre, else west), and the angle of
 * the middle of its wedge and how far out from the root its hub stands there.
 */
export type Slot = { x: number; y: number; east: boolean; mid: number; hubAt: number };

export type Wedges = {
  radius: number;
  slots: Slot[];
};

export type WedgeOptions = {
  /** The nearest a column may come to the root's centre. */
  nearest: number;
  /** The nearest a hub stands to the root's centre. */
  ring: number;
  /** The room a hub leaves between itself and its column, as a share of the column's height, so its lines fan out to
   *  the column's top and bottom at a readable slope. */
  fan: number;
  /** The room kept between neighbouring wedges, at the circle. */
  gap: number;
  /** Where the circle is cut, in radians: the first wedge starts here. */
  seam: number;
};

// How far down its inner edge a column hangs from the point on its ray: the anchor's fraction of the height.
// Hanging a tall column outward from the ray is what lets it stand square to the circle at any angle.
const HANG = [0, 0.25, 0.5, 0.75, 1] as const;
// The angular step the search for the next wedge's start advances by, and how far it looks before giving up.
const STEP = 0.004;
const REACH = Math.PI;
const BISECTIONS = 14;
const SEARCHES = 22;
// Rounding in the angles: a layout that fills the turn exactly still fits it.
const TOLERANCE = 1e-9;
// How many times the circle may double before the columns are given up as not fitting at any size.
const DOUBLINGS = 14;
// The parts of the leftover turn that go between the wedges, the most first; less than the last is not spreading.
const SPREADS = [1, 0.98, 0.96, 0.94] as const;
// How late, in radians, a wedge may start from where the spreading puts it.
const LATE = 0.03;
// A leftover turn smaller than this is only rounding the circle off; any more, and where the wedges stand matters.
const LEFTOVER = 0.5;
// How much larger than the tightest circle one may be asked for, in turn, to spread the leftover turn.
const GROWTH = [1, 1.05, 1.12, 1.25, 1.5, 2, 3] as const;

type Box = { x0: number; y0: number; x1: number; y1: number };

const wrap = (a: number) => {
  let r = a;
  while (r > Math.PI) r -= TAU;
  while (r <= -Math.PI) r += TAU;
  return r;
};

function boxAt(c: Column, distance: number, angle: number, hang: number): Box & { east: boolean } {
  const east = Math.cos(angle) >= 0;
  const px = distance * Math.cos(angle);
  const py = distance * Math.sin(angle);
  const y0 = py - hang * c.height;
  const x0 = east ? px : px - c.width;
  return { x0, y0, x1: x0 + c.width, y1: y0 + c.height, east };
}

const farthest = (b: Box) => Math.hypot(Math.max(-b.x0, b.x1), Math.max(-b.y0, b.y1));

function nearestTo(b: Box) {
  const dx = Math.max(b.x0, 0, -b.x1);
  const dy = Math.max(b.y0, 0, -b.y1);
  return Math.hypot(dx, dy);
}

/** The angles, relative to `angle`, of the lines from the root to the box's extreme corners. */
function span(b: Box, angle: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const [x, y] of [
    [b.x0, b.y0],
    [b.x1, b.y0],
    [b.x0, b.y1],
    [b.x1, b.y1],
  ] as const) {
    const a = wrap(Math.atan2(y, x) - angle);
    if (a < lo) lo = a;
    if (a > hi) hi = a;
  }
  return [lo, hi];
}

/** A column's place, where its wedge ends, and how far past the earliest it could start the circle let it. */
type Fit = { slot: Slot; end: number; late: number };

/** The column's place with its farthest corner on the circle `radius`, starting at or after `from`, or null. */
function fitColumn(c: Column, radius: number, from: number, o: WedgeOptions): Fit | null {
  const { gap, nearest } = o;
  let best: Fit | null = null;
  for (const hang of HANG) {
    for (let angle = from, travelled = 0; travelled <= REACH; angle += STEP, travelled += STEP) {
      // The column as far out as the circle lets it: its farthest corner on the circle.
      if (farthest(boxAt(c, nearest, angle, hang)) > radius) continue;
      let lo = nearest;
      let hi = radius;
      for (let i = 0; i < BISECTIONS; i++) {
        const mid = (lo + hi) / 2;
        if (farthest(boxAt(c, mid, angle, hang)) > radius) hi = mid;
        else lo = mid;
      }
      const box = boxAt(c, lo, angle, hang);
      if (nearestTo(box) < nearest) continue;
      let [before, after] = span(box, angle);
      const mid = angle + (before + after) / 2;
      let hubAt = 0;
      if (c.hub) {
        // The hub stands at the middle of the wedge, wholly on the column's side of the vertical axis, and the
        // wedge is as wide as the hub is where it stands.
        const reach =
          (c.hub.width / 2) * Math.abs(Math.sin(mid)) +
          (c.hub.height / 2) * Math.abs(Math.cos(mid));
        // The hub stands out by its column with the fan's room in front of it, never nearer the root than the ring.
        const room = Math.max(gap, o.fan * c.height);
        hubAt = Math.max(o.ring, nearestTo(box) - Math.hypot(c.hub.width, c.hub.height) / 2 - room);
        const across = Math.abs(Math.cos(mid)) * hubAt;
        if (across < c.hub.width / 2 + gap / 2) continue;
        // ...and clear of the column it joins.
        if ((box.east ? box.x0 : -box.x1) < across + c.hub.width / 2 + gap / 2) continue;
        if (nearestTo(box) < hubAt + Math.hypot(c.hub.width, c.hub.height) / 2 + gap) continue;
        const need = (2 * reach + gap) / hubAt;
        if (after - before < need) {
          const grow = (need - (after - before)) / 2;
          before -= grow;
          after += grow;
        }
      }
      if (angle + before < from + gap / lo) continue;
      if (!best || angle + after < best.end) {
        const late = angle + before - (from + gap / lo);
        best = {
          slot: { x: box.x0, y: box.y0, east: box.east, mid, hubAt },
          end: angle + after,
          late,
        };
      }
      break;
    }
  }
  return best;
}

/** Every column placed in turn from the seam, or null when they do not fit the full turn on this circle. */
function fitAll(
  columns: readonly Column[],
  radius: number,
  o: WedgeOptions,
  extra: number,
  strict = false,
): Fit[] | null {
  const fits: Fit[] = [];
  let from = o.seam + extra / 2;
  for (const c of columns) {
    const fit = fitColumn(c, radius, from, o);
    if (!fit) return null;
    // A strict spreading asks each wedge to start where it is put; a circle too small for that is too small.
    if (strict && fit.late > LATE) return null;
    fits.push(fit);
    from = fit.end + extra;
  }
  return from - extra / 2 - o.seam <= TAU + TOLERANCE ? fits : null;
}

/** The columns spread over the circle with as much of the leftover turn between the wedges as fits, or null when
 *  the circle is too small to spread them well. */
function spreadOn(columns: readonly Column[], radius: number, o: WedgeOptions): Fit[] | null {
  const tight = fitAll(columns, radius, o, 0);
  if (!tight) return null;
  const leftover = TAU - (tight[tight.length - 1]!.end - o.seam);
  // A circle the wedges fill is spread no further: moving any of them could leave one with nowhere to stand.
  if (leftover < LEFTOVER) return tight;
  const wanted = leftover / columns.length;
  // Where a column may stand is not monotone in the share (nothing stands dead north or south), so each share is tried.
  for (const part of SPREADS) {
    const fits = fitAll(columns, radius, o, wanted * part, true);
    if (fits) return fits;
  }
  return null;
}

/**
 * Stand the columns round the root, in order, clockwise from the seam, on the smallest circle that holds their
 * wedges. Whatever turn is left over is shared equally between the gaps.
 */
export function wedgesFor(columns: readonly Column[], options: WedgeOptions): Wedges {
  if (columns.length === 0) return { radius: options.nearest, slots: [] };
  const solved = solve(columns, options);
  // Hubs that together need more than the turn have no circle that holds them: the columns stand without them, and
  // the caller, which sees them crowd the ring, grows it.
  return (
    solved ??
    solve(
      columns.map(({ hub: _hub, ...rest }) => rest),
      options,
    )!
  );
}

function solve(columns: readonly Column[], options: WedgeOptions): Wedges | null {
  // The circle starts where the largest column fits at all, and grows until every wedge fits.
  const biggest = Math.max(...columns.map((c) => Math.hypot(c.width, c.height)));
  let lo = options.nearest;
  let hi = options.nearest + biggest;
  for (let doublings = 0; !fitAll(columns, hi, options, 0); doublings++) {
    if (doublings >= DOUBLINGS) return null;
    lo = hi;
    hi *= 2;
  }
  for (let i = 0; i < SEARCHES; i++) {
    const mid = (lo + hi) / 2;
    if (fitAll(columns, mid, options, 0)) hi = mid;
    else lo = mid;
  }
  const tight = fitAll(columns, hi, options, 0)!;
  // The leftover turn goes between the wedges. A circle just big enough for the tightest fit may not hold a column
  // at the angle the spreading puts it (a tall column fits north and south sooner than east and west), so the
  // circle grows until the spreading uses most of what is left.
  for (const grow of GROWTH) {
    const spread = spreadOn(columns, hi * grow, options);
    if (spread) return { radius: hi * grow, slots: spread.map((f) => f.slot) };
  }
  return { radius: hi, slots: tight.map((f) => f.slot) };
}
