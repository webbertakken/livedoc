import { describe, expect, it } from 'vitest';
import { crossesHull, hullOf, nearReach, spanFrom } from './mind-fan-body';

// docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle": a branch's outline, the shadow it casts
// from the root, and the rule that a line from the root crosses no other branch's flower.

const ORIGIN = { x: 0, y: 0 };
const square = (half: number) =>
  hullOf([
    { x: -half, y: -half },
    { x: half, y: -half },
    { x: half, y: half },
    { x: -half, y: half },
  ]);

describe('hullOf', () => {
  it('is the corners that stick out, never a point inside', () => {
    const hull = hullOf([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
      { x: 5, y: 5 },
      { x: 5, y: 0 },
    ]);
    expect(hull).toHaveLength(4);
    expect(hull).not.toContainEqual({ x: 5, y: 5 });
    expect(hull).not.toContainEqual({ x: 5, y: 0 });
  });
});

describe('nearReach', () => {
  it('is how far the outline reaches back towards the root, by the direction it stands in', () => {
    const wide = hullOf([
      { x: -100, y: -50 },
      { x: 100, y: -50 },
      { x: 100, y: 50 },
      { x: -100, y: 50 },
    ]);
    expect(nearReach(wide, 0)).toBeCloseTo(100, 9);
    expect(nearReach(wide, Math.PI / 2)).toBeCloseTo(50, 9);
  });
});

describe('spanFrom: the shadow an outline casts', () => {
  it('reads the turn hidden either side of the direction the outline stands in', () => {
    const span = spanFrom(square(1), { x: 10, y: 0 }, ORIGIN, 0);
    expect(span.from).toBeCloseTo(-Math.atan(1 / 9), 9);
    expect(span.to).toBeCloseTo(Math.atan(1 / 9), 9);
  });

  it('shrinks as the outline moves out, as a disc’s shadow does', () => {
    let last = Infinity;
    for (const far of [3, 5, 9, 20, 60]) {
      const span = spanFrom(square(1), { x: far, y: 0 }, ORIGIN, 0);
      expect(span.to - span.from).toBeLessThan(last);
      last = span.to - span.from;
    }
  });

  it('reads differently from where a line leaves the root than from its centre', () => {
    const fromCentre = spanFrom(square(1), { x: 10, y: 0 }, ORIGIN, 0);
    const fromFace = spanFrom(square(1), { x: 10, y: 0 }, { x: 0, y: 2 }, 0);
    expect(fromFace.to).toBeLessThan(fromCentre.to);
  });
});

describe('crossesHull: a line from the root against another branch’s flower', () => {
  const hull = square(10);
  const at = { x: 100, y: 0 };

  it('finds a line through the outline', () => {
    expect(crossesHull(ORIGIN, { x: 200, y: 0 }, hull, at)).toBe(true);
    expect(crossesHull(ORIGIN, { x: 200, y: 12 }, hull, at)).toBe(true);
  });

  it('passes a line that runs by it, or along its edge', () => {
    expect(crossesHull(ORIGIN, { x: 200, y: 60 }, hull, at)).toBe(false);
    expect(crossesHull({ x: 0, y: 10 }, { x: 200, y: 10 }, hull, at)).toBe(false);
  });

  it('passes a line that stops in front of it', () => {
    expect(crossesHull(ORIGIN, { x: 80, y: 0 }, hull, at)).toBe(false);
  });

  it('finds a line that ends inside it', () => {
    expect(crossesHull(ORIGIN, { x: 100, y: 0 }, hull, at)).toBe(true);
  });
});
