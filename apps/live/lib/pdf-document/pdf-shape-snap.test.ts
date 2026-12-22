// docs/specs/035-pdf-documents/marks.md "Making a mark": Snapping. Each way apart, to the nearest line running past the
// point, within reach; the page's own lines, its boxes' sides and its edges.
import { describe, expect, it } from 'vitest';
import type { PageRules } from '@livedoc/pdf-documents';
import { sidesOf, snapPoint, snapRulesOf } from './pdf-shape-snap';

// An upright line at x 100 from y 200 to 300, a level one at y 250 from x 50 to 400, and a box.
const RULES: PageRules = {
  lines: [
    [100, 300, 100, 200],
    [50, 250, 400, 250],
    [10, 10, 40, 60],
  ],
  boxes: [[200, 500, 300, 560]],
  circles: [[0, 0, 9, 9]],
  cut: false,
};
const lines = [snapRulesOf(RULES)];
const PAGE = [0, 0, 612, 792] as const;

describe('a point of a line or shape', () => {
  it('snaps across to an upright line and up or down to a level one, each apart', () => {
    expect(snapPoint({ x: 104, y: 280 }, lines, 6)).toEqual({
      at: { x: 100, y: 280 },
      lines: [[100, 200, 100, 300]],
    });
    expect(snapPoint({ x: 97, y: 253 }, lines, 6)).toEqual({
      at: { x: 100, y: 250 },
      lines: [
        [100, 200, 100, 300],
        [50, 250, 400, 250],
      ],
    });
  });

  it('takes a box’s corner, and the nearer of two lines', () => {
    expect(snapPoint({ x: 298, y: 563 }, lines, 6).at).toEqual({ x: 300, y: 560 });
    const near = [...lines, sidesOf([102, 200, 180, 300])];
    expect(snapPoint({ x: 101.5, y: 220 }, near, 6).at.x).toBe(102);
  });

  it('stays where no line is so near, nor runs past it', () => {
    const at = { x: 104, y: 320 };
    expect(snapPoint(at, lines, 6)).toEqual({ at, lines: [] });
    expect(snapPoint({ x: 107, y: 280 }, lines, 6).at).toEqual({ x: 107, y: 280 });
    // A slanted line is none to snap to.
    expect(snapPoint({ x: 11, y: 11 }, lines, 6).at).toEqual({ x: 11, y: 11 });
  });

  it('snaps to the page’s edges', () => {
    expect(snapPoint({ x: 3, y: 790 }, [sidesOf(PAGE)], 6).at).toEqual({ x: 0, y: 792 });
  });
});
