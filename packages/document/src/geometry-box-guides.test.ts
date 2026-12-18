import { describe, expect, it } from 'vitest';
import { boxAlignmentGuides, snapBoxToBoxes } from './index';

// Snapping and guides against plain boxes, as a PDF page's pictures, shapes, box and margins are measured.

const PAGE = { x: 0, y: 0, width: 600, height: 800 };

describe('a box snapped to plain boxes', () => {
  it('snaps each axis apart to its nearest line within the threshold', () => {
    // Its middle across is 4 off the page's middle; its bottom 2 off another box's top.
    const moved = { x: 254, y: 302, width: 100, height: 50 };
    const other = { x: 10, y: 250, width: 40, height: 50 };
    expect(snapBoxToBoxes(moved, [PAGE, other], 6)).toEqual({
      dx: -4,
      dy: -2,
      snappedX: true,
      snappedY: true,
    });
    expect(snapBoxToBoxes(moved, [PAGE, other], 1)).toEqual({
      dx: 0,
      dy: 0,
      snappedX: false,
      snappedY: false,
    });
  });

  it('draws a guide for every line it meets, spanning the boxes on it', () => {
    const moved = { x: 250, y: 300, width: 100, height: 50 };
    const other = { x: 10, y: 250, width: 40, height: 50 };
    expect(boxAlignmentGuides(moved, [PAGE, other])).toEqual([
      { axis: 'x', position: 300, start: 0, end: 800 },
      { axis: 'y', position: 300, start: 10, end: 350 },
    ]);
  });
});
