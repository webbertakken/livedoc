import { describe, expect, it } from 'vitest';
import { rectsIntersect, type Rect } from './geometry-primitives';
import { stretchReaches, type Stretch } from './path-stretches';
import { createRectTree } from './rect-tree';

const randomFrom = (start: number) => {
  let seed = start;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
};
const rects = (n: number, rand: () => number): Rect[] =>
  Array.from({ length: n }, () => ({
    x: rand() * 2000 - 1000,
    y: rand() * 2000 - 1000,
    width: rand() * 200,
    height: rand() * 200,
  }));

describe('createRectTree', () => {
  it('answers what asking every rect would, in the order they went in', () => {
    const rand = randomFrom(3);
    const all = rects(300, rand);
    const planted = createRectTree(all.map((r, i) => [i, r] as const));
    const grown = createRectTree<number>();
    all.forEach((r, i) => grown.add(i, r));
    for (const asked of rects(60, rand)) {
      const line: Stretch = {
        a: { x: asked.x, y: asked.y },
        b: { x: asked.y, y: asked.x },
        reach: 5,
      };
      const meeting = all.flatMap((r, i) => (rectsIntersect(r, asked) ? [i] : []));
      const along = all.flatMap((r, i) => (stretchReaches(line, r) ? [i] : []));
      for (const tree of [planted, grown]) {
        expect(tree.meeting(asked)).toEqual(meeting);
        expect(tree.meetsAny(asked)).toBe(meeting.length > 0);
        expect(tree.along([line, line])).toEqual(along);
      }
    }
  });

  it('holds many rects on one spot', () => {
    const spot = { x: 0, y: 0, width: 10, height: 10 };
    const tree = createRectTree(Array.from({ length: 100 }, (_, i) => [i, spot] as const));
    expect(tree.meeting({ x: 5, y: 5, width: 1, height: 1 })).toHaveLength(100);
  });

  it('leaves out rects nothing can meet', () => {
    const tree = createRectTree([['nan', { x: NaN, y: 0, width: 1, height: 1 }]]);
    tree.add('inside out', { x: 0, y: 0, width: -5, height: 5 });
    expect(tree.meeting({ x: -100, y: -100, width: 200, height: 200 })).toEqual([]);
    expect(tree.meetsAny({ x: -100, y: -100, width: 200, height: 200 })).toBe(false);
  });
});
