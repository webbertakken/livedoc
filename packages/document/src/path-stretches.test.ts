import { describe, expect, it } from 'vitest';
import { pathStretches, stretchReaches } from './path-stretches';

const at = (x: number, y: number) => ({ x, y, width: 0, height: 0 });

describe('pathStretches', () => {
  it('is one stretch for each line, and a move draws nothing', () => {
    expect(pathStretches('M 0 0 L 10 0 M 50 50 L 50 60', 2)).toEqual([
      { a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, reach: 2 },
      { a: { x: 50, y: 50 }, b: { x: 50, y: 60 }, reach: 2 },
    ]);
  });

  it('reaches every point of a curve and little else', () => {
    const [from, c1, c2, to] = [
      [0, 0],
      [0, 900],
      [2000, -900],
      [2000, 0],
    ] as const;
    const stretches = pathStretches(`M 0 0 C ${c1.join(' ')} ${c2.join(' ')} ${to.join(' ')}`, 0)!;
    for (let i = 0; i <= 500; i++) {
      const t = i / 500;
      const on = (k: 0 | 1) =>
        (1 - t) ** 3 * from[k] +
        3 * (1 - t) ** 2 * t * c1[k] +
        3 * (1 - t) * t ** 2 * c2[k] +
        t ** 3 * to[k];
      const point = { x: on(0) - 0.01, y: on(1) - 0.01, width: 0.02, height: 0.02 };
      expect(stretches.some((s) => stretchReaches(s, point))).toBe(true);
    }
    expect(Math.max(...stretches.map((s) => s.reach))).toBeLessThan(20);
  });

  it('is null for a path it cannot read', () => {
    expect(pathStretches('M 0 0 A 1 1 0 0 0 9 9', 0)).toBeNull();
    expect(pathStretches('L 5 5', 0)).toBeNull();
    expect(pathStretches('M 0 0 L NaN 4', 0)).toBeNull();
    expect(pathStretches('10 10', 0)).toBeNull();
  });
});

describe('stretchReaches', () => {
  const level = { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, reach: 5 };
  const upright = { a: { x: 0, y: 0 }, b: { x: 0, y: 100 }, reach: 5 };
  const slanted = { a: { x: 0, y: 0 }, b: { x: 100, y: 100 }, reach: 5 };

  it('is true up to its reach and false past it', () => {
    expect(stretchReaches(level, at(50, 5))).toBe(true);
    expect(stretchReaches(level, at(50, 6))).toBe(false);
    expect(stretchReaches(level, at(106, 0))).toBe(false);
    expect(stretchReaches(upright, at(5, 50))).toBe(true);
    expect(stretchReaches(upright, at(6, 50))).toBe(false);
    expect(stretchReaches(upright, at(0, 106))).toBe(false);
    expect(stretchReaches(slanted, at(50, 45))).toBe(true);
    expect(stretchReaches(slanted, at(90, 10))).toBe(false);
  });
});
