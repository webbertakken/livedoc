import { describe, expect, it } from 'vitest';
import { boxOf, crosses, faceTowards, spokeBetween, turnFrom } from './mind-flower-geometry';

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

describe('turnFrom', () => {
  it('measures clockwise from a direction, within one turn', () => {
    expect(turnFrom(Math.PI / 2, 0)).toBeCloseTo(Math.PI / 2);
    expect(turnFrom(-Math.PI / 2, 0)).toBeCloseTo((3 * Math.PI) / 2);
  });
});
