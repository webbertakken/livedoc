import { describe, expect, it } from 'vitest';
import {
  boxOf,
  crosses,
  faceTowards,
  facesTowards,
  spokeBetween,
  spokesBetween,
  turnFrom,
} from './mind-flower-geometry';

// docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle": lines pass no box but their own ends.

describe('crosses', () => {
  const box = boxOf(10, 10, 20, 20);

  it('finds a line through a box', () => {
    expect(crosses({ x: 0, y: 20 }, { x: 40, y: 20 }, box, 0)).toBe(true);
  });

  it('passes a line that runs alongside a box, level with it but outside', () => {
    expect(crosses({ x: 0, y: 5 }, { x: 40, y: 5 }, box, 0)).toBe(false);
    expect(crosses({ x: 5, y: 0 }, { x: 5, y: 40 }, box, 0)).toBe(false);
  });

  it('counts the clearance kept round a box', () => {
    expect(crosses({ x: 0, y: 5 }, { x: 40, y: 5 }, box, 6)).toBe(true);
  });

  it('passes a line that stops short of a box', () => {
    expect(crosses({ x: 0, y: 20 }, { x: 5, y: 20 }, box, 0)).toBe(false);
  });
});

describe('faceTowards and spokeBetween', () => {
  const wide = boxOf(0, 0, 200, 40);

  it('leaves a wide box through its side for a level target and its top or bottom for a steep one', () => {
    expect(faceTowards(wide, { x: 500, y: 30 })).toEqual({ x: 200, y: 20 });
    expect(faceTowards(wide, { x: 120, y: -400 })).toEqual({ x: 100, y: 0 });
    expect(faceTowards(wide, { x: 100, y: 20 })).toEqual({ x: 200, y: 20 });
  });

  it('joins two boxes face to face', () => {
    expect(spokeBetween(wide, boxOf(400, 0, 100, 40))).toEqual({
      from: { x: 200, y: 20 },
      to: { x: 400, y: 20 },
    });
  });
});

describe('facesTowards and spokesBetween: the lines rounding to whole pixels may draw', () => {
  const wide = boxOf(0, 0, 200, 40);

  it('is the one face when the direction is well off the box’s diagonal', () => {
    expect(facesTowards(wide, { x: 500, y: 30 })).toEqual([{ x: 200, y: 20 }]);
    expect(facesTowards(wide, { x: 120, y: -400 })).toEqual([{ x: 100, y: 0 }]);
  });

  it('is both faces within a pixel of the diagonal, the one drawn now first', () => {
    // The diagonal of a 200 by 40 box rises one in five: (600, 120) lies on it, (600, 121) just past it.
    expect(facesTowards(wide, { x: 600, y: 119.5 })).toEqual([
      { x: 200, y: 20 },
      { x: 100, y: 40 },
    ]);
    expect(facesTowards(wide, { x: 600, y: 121 })).toEqual([
      { x: 100, y: 40 },
      { x: 200, y: 20 },
    ]);
  });

  it('draws every line between two boxes that rounding may choose, the present one first', () => {
    const level = boxOf(400, 0, 100, 40);
    expect(spokesBetween(wide, level)).toEqual([spokeBetween(wide, level)]);
    const onDiagonal = boxOf(550, 100.5, 100, 40);
    const lines = spokesBetween(wide, onDiagonal);
    expect(lines[0]).toEqual(spokeBetween(wide, onDiagonal));
    expect(lines.map((l) => l.from)).toContainEqual({ x: 200, y: 20 });
    expect(lines.map((l) => l.from)).toContainEqual({ x: 100, y: 40 });
  });
});

describe('turnFrom', () => {
  it('measures clockwise from a direction, within one turn', () => {
    expect(turnFrom(Math.PI / 2, 0)).toBeCloseTo(Math.PI / 2);
    expect(turnFrom(-Math.PI / 2, 0)).toBeCloseTo((3 * Math.PI) / 2);
  });
});
