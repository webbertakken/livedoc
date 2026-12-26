// redaction-and-protection.md "What applying does to the content": the boxes a pattern is known to be seen in.
import { describe, expect, it } from 'vitest';
import type { Box } from './mark';
import { boundsUnder, boxesApart, corners, EVERYWHERE, isUpright } from './redaction-boxes';

const upright = (...box: Box) => corners(box, [1, 0, 0, 1, 0, 0]);

describe('isUpright', () => {
  it('knows a box whichever way it is turned or closed, and no other shape', () => {
    const box = upright(0, 0, 10, 5);
    expect(isUpright(box)).toBe(true);
    expect(isUpright({ ...box, points: [...box.points, box.points[0]!] })).toBe(true);
    expect(isUpright(corners([0, 0, 10, 5], [0, 1, -1, 0, 0, 0]))).toBe(true);
    expect(isUpright(corners([0, 0, 10, 5], [1, 1, -1, 1, 0, 0]))).toBe(false);
    expect(isUpright({ ...box, points: box.points.slice(1) })).toBe(false);
  });
});

describe('boxesApart', () => {
  const open: Box[] = [[0, 0, 20, 20]];
  it('keeps what of each lies in the open', () => {
    expect(boxesApart([upright(5, 5, 30, 10), upright(5, 10, 30, 15)], open)).toEqual([
      [5, 5, 20, 10],
      [5, 10, 20, 15],
    ]);
  });
  it('knows none where two share ground, one is no box, or there are too many', () => {
    expect(boxesApart([upright(0, 0, 9, 9), upright(5, 5, 12, 12)], open)).toEqual([]);
    expect(boxesApart([corners([0, 0, 9, 9], [1, 1, -1, 1, 0, 0])], open)).toEqual([]);
    const row = (count: number) =>
      Array.from({ length: count }, (_, at) => upright(at, 0, at + 1, 1));
    expect(boxesApart(row(65), open)).toEqual([]);
    expect(
      boxesApart(
        row(20),
        Array.from({ length: 4 }, () => open[0]!),
      ),
    ).toEqual([]);
  });
});

it('a box without an end has none under any matrix', () => {
  expect(boundsUnder(EVERYWHERE, [2, 0, 0, 2, 1, 1])).toEqual(EVERYWHERE);
});
