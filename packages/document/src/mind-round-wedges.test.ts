import { describe, expect, it } from 'vitest';
import { TAU, wedgesFor, type Column } from './mind-round-wedges';

// docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle".

const OPTIONS = { nearest: 600, ring: 420, share: 0.5, gap: 48, seam: Math.PI };
const HUB = { width: 230, height: 64 };
const column = (width: number, height: number): Column => ({ width, height, hub: HUB });

const boxOf = (c: Column, s: { x: number; y: number }) => ({
  x0: s.x,
  y0: s.y,
  x1: s.x + c.width,
  y1: s.y + c.height,
});

/** The angles, from the root's centre, of the lines to a box's extreme corners, measured from the seam. */
function wedgeOf(b: ReturnType<typeof boxOf>) {
  const angles = [
    [b.x0, b.y0],
    [b.x1, b.y0],
    [b.x0, b.y1],
    [b.x1, b.y1],
  ].map(([x, y]) => (Math.atan2(y!, x!) + TAU - Math.PI) % TAU);
  return [Math.min(...angles), Math.max(...angles)] as const;
}

describe('wedgesFor', () => {
  const columns = [
    column(500, 1800),
    column(480, 600),
    column(520, 2300),
    column(450, 900),
    column(500, 1500),
    column(470, 2000),
  ];
  const { radius, slots } = wedgesFor(columns, OPTIONS);

  it('gives every column a slot, in order', () => {
    expect(slots).toHaveLength(columns.length);
  });

  it('stands every column inside the circle', () => {
    columns.forEach((c, i) => {
      const b = boxOf(c, slots[i]!);
      const far = Math.hypot(Math.max(-b.x0, b.x1), Math.max(-b.y0, b.y1));
      expect(far).toBeLessThanOrEqual(radius + 0.01);
    });
  });

  it('keeps every column its distance from the root', () => {
    columns.forEach((c, i) => {
      const b = boxOf(c, slots[i]!);
      const near = Math.hypot(Math.max(b.x0, 0, -b.x1), Math.max(b.y0, 0, -b.y1));
      expect(near).toBeGreaterThanOrEqual(OPTIONS.nearest - 0.01);
    });
  });

  it('gives every column a wedge of its own: no two overlap, and they read in order from the seam', () => {
    const wedges = columns.map((c, i) => wedgeOf(boxOf(c, slots[i]!)));
    for (let i = 1; i < wedges.length; i++)
      expect(wedges[i]![0]).toBeGreaterThan(wedges[i - 1]![1]);
    expect(wedges[wedges.length - 1]![1]).toBeLessThan(TAU);
  });

  it('grows the column to the side it stands on', () => {
    slots.forEach((s) => expect(s.east).toBe(s.x >= 0));
  });

  it('stands every hub wholly on its column’s side of the root’s vertical axis, in its wedge', () => {
    slots.forEach((s) => {
      const x = OPTIONS.ring * Math.cos(s.mid);
      expect(s.east ? x : -x).toBeGreaterThanOrEqual(HUB.width / 2);
    });
  });

  it('gives a hub a wedge as wide as the hub where it stands', () => {
    // Narrow columns at the top and bottom of the circle would leave a hub wider than its wedge.
    const narrow = Array.from({ length: 8 }, () => column(500, 300));
    const around = wedgesFor(narrow, OPTIONS);
    around.slots.forEach((s, i) => {
      const [lo, hi] = wedgeOf(boxOf(narrow[i]!, s));
      const reach =
        (HUB.width / 2) * Math.abs(Math.sin(s.mid)) + (HUB.height / 2) * Math.abs(Math.cos(s.mid));
      expect(hi - lo).toBeGreaterThanOrEqual(0);
      expect(2 * reach).toBeLessThanOrEqual(OPTIONS.ring * (hi - lo) + HUB.width);
    });
  });

  it('grows the circle when a column is added', () => {
    const squeezed = wedgesFor([...columns, column(500, 1800)], OPTIONS);
    expect(squeezed.radius).toBeGreaterThan(radius);
  });

  it('gives a taller column a wider wedge', () => {
    const wedges = columns.map((c, i) => wedgeOf(boxOf(c, slots[i]!)));
    const width = (i: number) => wedges[i]![1] - wedges[i]![0];
    // The 2300 px column takes more of the turn than the 600 px one, whichever side each stands.
    expect(width(2)).toBeGreaterThan(width(1));
  });

  it('stands a lone column east, where a first branch points', () => {
    const one = wedgesFor([column(500, 400)], OPTIONS);
    const s = one.slots[0]!;
    const mid = s.y + 200;
    expect(s.east).toBe(true);
    expect(Math.abs(mid)).toBeLessThan(250);
  });

  it('answers an empty map with no slots', () => {
    expect(wedgesFor([], OPTIONS).slots).toEqual([]);
  });

  it('is deterministic', () => {
    expect(wedgesFor(columns, OPTIONS)).toEqual({ radius, slots });
  });
});

describe('wedgesFor: hubs that need more than the turn', () => {
  it('stands the columns without their hubs, for the caller to grow the ring', () => {
    // Eight hubs 230 wide on a ring 50 across need far more than a full turn between them.
    const columns = Array.from({ length: 8 }, () => column(500, 600));
    const { slots } = wedgesFor(columns, { ...OPTIONS, ring: 50 });
    expect(slots).toHaveLength(8);
    slots.forEach((s) => expect(Number.isFinite(s.x) && Number.isFinite(s.y)).toBe(true));
  });
});
