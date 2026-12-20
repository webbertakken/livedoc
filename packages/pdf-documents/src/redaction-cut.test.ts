// redaction-and-protection.md "What applying does to the content": shapes are cut, a stroke keeping its runs outside
// every mark, a fill its area outside every mark.
import { describe, expect, it } from 'vitest';
import type { Box } from './mark';
import { RedactionCut, type CutOutline, type CutPoint } from './redaction-cut';

const BOX: Box = [40, 40, 60, 60];
const line = (...points: [number, number][]): CutOutline => ({
  points: points.map(([x, y]) => ({ x, y })),
  closed: false,
});
const square = (left: number, bottom: number, side: number): CutOutline => ({
  points: [
    { x: left, y: bottom },
    { x: left + side, y: bottom },
    { x: left + side, y: bottom + side },
    { x: left, y: bottom + side },
  ],
  closed: true,
});
const area = (points: readonly CutPoint[]) =>
  Math.abs(
    points.reduce((sum, p, at) => {
      const n = points[(at + 1) % points.length]!;
      return sum + p.x * n.y - n.x * p.y;
    }, 0) / 2,
  );

describe('RedactionCut', () => {
  it('tells whether a shape passes under a mark, even a line crossing it with no point inside', () => {
    expect(RedactionCut.touches([line([0, 50], [100, 50])], [BOX])).toBe(true);
    expect(RedactionCut.touches([line([0, 10], [100, 10])], [BOX])).toBe(false);
  });

  it('keeps a line’s runs either side of a mark', () => {
    expect(RedactionCut.strokes([line([0, 50], [100, 50])], [BOX])).toEqual([
      line([0, 50], [40, 50]),
      line([60, 50], [100, 50]),
    ]);
  });

  it('keeps a bent line one run where it bends outside every mark', () => {
    expect(RedactionCut.strokes([line([0, 0], [100, 0], [100, 50], [0, 50])], [BOX])).toEqual([
      line([0, 0], [100, 0], [100, 50], [60, 50]),
      line([40, 50], [0, 50]),
    ]);
  });

  it('leaves an outline no mark meets as it is, and nothing of one wholly under a mark', () => {
    const away = square(0, 0, 10);
    expect(RedactionCut.strokes([away], [BOX])).toEqual([away]);
    expect(RedactionCut.strokes([square(45, 45, 5)], [BOX])).toEqual([]);
    expect(RedactionCut.fills([square(45, 45, 5)], [BOX])).toEqual([]);
  });

  it('keeps a fill’s area outside every mark, in pieces that do not overlap', () => {
    const pieces = RedactionCut.fills([square(0, 0, 100)], [BOX]);
    expect(pieces).toHaveLength(4);
    expect(pieces.reduce((sum, piece) => sum + area(piece.points), 0)).toBeCloseTo(10_000 - 400);
    expect(
      pieces.every(({ points }) =>
        points.every(({ x, y }) => !(x > 40 && x < 60 && y > 40 && y < 60)),
      ),
    ).toBe(true);
  });

  it('cuts by every mark', () => {
    const pieces = RedactionCut.fills([square(0, 0, 100)], [BOX, [0, 0, 10, 100]]);
    expect(pieces.reduce((sum, piece) => sum + area(piece.points), 0)).toBeCloseTo(
      10_000 - 400 - 1000,
    );
  });
});
