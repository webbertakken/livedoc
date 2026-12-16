import { describe, expect, it, vi } from 'vitest';
import { createShape } from './factories';
import { crossesHull, outlineOf } from './mind-fan-body';
import type { Cluster } from './mind-fan-fit';
import { packRound } from './mind-fan-pack';
import { tile } from './mind-fan-tile';
import { mindGaps } from './mind-flow';
import { centredBox, crosses, overlaps, shift } from './mind-flower-geometry';

// docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle": the root's branches in two ranks, with
// branches of one box each, so every place can be checked by hand.

// The tiling as it is, watched: how far each seam was opened is not to be seen from the places alone.
vi.mock('./mind-fan-tile', async (original) => {
  const actual = await original<typeof import('./mind-fan-tile')>();
  return { ...actual, tile: vi.fn(actual.tile) };
});

const gaps = mindGaps('compact');
const own = centredBox({ x: 0, y: 0 }, 200, 200);

/** A branch of one box. */
const leaf = (width: number, height: number): Cluster => {
  const box = centredBox({ x: 0, y: 0 }, width, height);
  return {
    node: createShape('mind-node', 0, 0),
    boxes: [box],
    lines: [],
    reach: Math.hypot(width, height) / 2,
    bounds: box,
    children: [],
  };
};

const turnOf = (p: { x: number; y: number }) =>
  (Math.atan2(p.y, p.x) + Math.PI + 2 * Math.PI) % (2 * Math.PI);

describe('packRound', () => {
  it('stands sixteen like branches in two ranks, though every seam lies on a diagonal of the root', () => {
    const branch = leaf(180, 180);
    const placed = packRound(16, () => branch, own, gaps)!;
    expect(placed).toHaveLength(16);
    const far = placed.map((p) => Math.hypot(p.at.x, p.at.y));
    // Every second one behind: further out than both its neighbours.
    const behind = far.filter((d, i) => d > far[(i + 15) % 16]! && d > far[(i + 1) % 16]!);
    expect(behind).toHaveLength(8);
    // In the order they were given, clockwise from the seam on the west side.
    const turns = placed.map((p) => turnOf(p.at));
    for (let i = 1; i < 16; i++) expect(turns[i]).toBeGreaterThan(turns[i - 1]!);
    for (let i = 0; i < 16; i++) {
      for (let j = 0; j < 16; j++) {
        if (i === j) continue;
        // No two boxes nearer than the gap between siblings, no line behind a box, none through an outline.
        expect(overlaps(placed[i]!.boxes[0]!, placed[j]!.boxes[0]!, gaps.sibling)).toBe(false);
        const { from, to } = placed[i]!.spoke;
        expect(crosses(from, to, placed[j]!.boxes[0]!, 0)).toBe(false);
        expect(crossesHull(from, to, outlineOf(branch.boxes, 0), placed[j]!.at)).toBe(false);
      }
    }
  });

  it('opens a seam no line from the root’s faces can pass, and stands the back branch behind it then', () => {
    vi.mocked(tile).mockClear();
    const branch = leaf(300, 160);
    const placed = packRound(14, () => branch, own, gaps)!;
    const far = placed.map((p) => Math.hypot(p.at.x, p.at.y));
    expect(far.filter((d, i) => d > far[(i + 13) % 14]! && d > far[(i + 1) % 14]!)).toHaveLength(7);
    // The seams as the last tiling was given them: one at least opened, none by more than the most allowed.
    const opened = vi.mocked(tile).mock.calls.at(-1)![4];
    expect(Math.max(...opened)).toBeGreaterThan(0);
    expect(Math.max(...opened)).toBeLessThanOrEqual(0.12 + 1e-9);
    for (let i = 0; i < 14; i++) {
      for (let j = 0; j < 14; j++) {
        if (i === j) continue;
        expect(overlaps(placed[i]!.boxes[0]!, placed[j]!.boxes[0]!, gaps.sibling)).toBe(false);
        const { from, to } = placed[i]!.spoke;
        expect(crosses(from, to, placed[j]!.boxes[0]!, 0)).toBe(false);
      }
    }
  });

  it('stands the front branches round one clearing, each touching it', () => {
    const branch = leaf(180, 180);
    const placed = packRound(16, () => branch, own, gaps)!;
    const far = placed.map((p) => Math.hypot(p.at.x, p.at.y));
    const fronts = placed.filter(
      (_, i) => !(far[i]! > far[(i + 15) % 16]! && far[i]! > far[(i + 1) % 16]!),
    );
    const nearest = fronts.map((p) => {
      const angle = Math.atan2(p.at.y, p.at.x);
      const grown = outlineOf(branch.boxes, gaps.sibling / 2);
      return Math.min(
        ...grown.map((c) => (p.at.x + c.x) * Math.cos(angle) + (p.at.y + c.y) * Math.sin(angle)),
      );
    });
    expect(Math.max(...nearest) - Math.min(...nearest)).toBeLessThan(0.5);
  });

  it('answers with nothing when a branch can stand nowhere: its own child lies across every line to it', () => {
    // A branch whose second box surrounds its own: whatever line comes in passes it.
    const blocked = (): Cluster => {
      const cluster = leaf(100, 40);
      const around = centredBox({ x: 0, y: 0 }, 400, 400);
      return { ...cluster, boxes: [cluster.boxes[0]!, around], bounds: around, reach: 283 };
    };
    expect(packRound(3, blocked, own, gaps)).toBeNull();
    // Enough of them to fold into two ranks: refused there, then refused as one rank too.
    expect(packRound(14, blocked, own, gaps)).toBeNull();
  });

  it('keeps a lone branch east of the root, against its circle', () => {
    const placed = packRound(1, () => leaf(200, 60), own, gaps)!;
    expect(placed[0]!.at.y).toBeCloseTo(0, 6);
    const least = Math.hypot(100, 100) + Math.SQRT2 * gaps.child;
    expect(shift(placed[0]!.boxes[0]!, { x: 0, y: 0 }).x0 - gaps.sibling / 2).toBeCloseTo(least, 6);
  });
});
