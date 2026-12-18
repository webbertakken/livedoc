import { describe, expect, it } from 'vitest';
import { PDF_MARK_MADE_RANK } from './limits';
import { Mark } from './mark';
import { MarkOrder } from './mark-order';

// marks.md "Changing a mark": Arrange (A mark's rank, The steps, Past a mark the file draws, In the file).

const markOf = (id: string, made: number, extra: Record<string, unknown> = {}, page = 'p:1') =>
  Mark.parse({
    id,
    page,
    kind: 'rectangle',
    rect: [1, 2, 3, 4],
    width: 2,
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: made,
    modifiedAt: made,
    ...extra,
  })!;

const ids = (marks: readonly Mark[]) => marks.map(({ id }) => id);

describe('a mark’s order', () => {
  it('is read from the live changes, any finite number', () => {
    expect(markOf('a', 1, { order: -2.5 }).order).toBe(-2.5);
    expect(markOf('a', 1, { order: Number.NaN })).not.toHaveProperty('order');
  });

  it('draws the marks LiveDoc draws as made, then by id, each page apart', () => {
    const marks = [markOf('b', 2), markOf('c', 1), markOf('a', 2), markOf('z', 0, {}, 'p:2')];
    expect(ids(MarkOrder.drawn(marks))).toEqual(['c', 'a', 'b', 'z']);
  });

  it('draws a mark given an order at it', () => {
    const marks = [
      markOf('a', 1),
      markOf('b', 2),
      markOf('c', 3, { order: PDF_MARK_MADE_RANK - 1 }),
    ];
    expect(ids(MarkOrder.drawn(marks))).toEqual(['c', 'a', 'b']);
  });
});

describe('arranging marks', () => {
  const live = [markOf('a', 1), markOf('b', 2), markOf('c', 3)];

  it('brings one to the front, and is dimmed there', () => {
    const done = MarkOrder.arrange(live, [], ['a'], 'front');
    expect(done).toEqual({ orders: new Map([['a', PDF_MARK_MADE_RANK + 3]]), taken: [] });
    expect(MarkOrder.arrange(live, [], ['c'], 'front')).toBeNull();
    expect(MarkOrder.arrange(live, [], ['c'], 'forward')).toBeNull();
  });

  it('brings one forward past the next only', () => {
    const done = MarkOrder.arrange(live, [], ['a'], 'forward')!;
    const moved = live.map((mark) =>
      mark.id === 'a' ? { ...mark, order: done.orders.get('a')! } : mark,
    );
    expect(ids(MarkOrder.drawn(moved))).toEqual(['b', 'a', 'c']);
  });

  it('moves several as one, their own order kept', () => {
    const done = MarkOrder.arrange(live, [], ['b', 'a'], 'front')!;
    expect(done.orders.get('a')).toBeLessThan(done.orders.get('b')!);
    expect(done.orders.get('a')).toBeGreaterThan(PDF_MARK_MADE_RANK + 2);
  });

  const file = [markOf('f0', 0), markOf('f1', 0), markOf('f2', 0)];

  it('takes a file’s own mark brought to the front as LiveDoc’s', () => {
    const done = MarkOrder.arrange([], file, ['f0'], 'front')!;
    expect(done.taken).toEqual(['f0']);
    expect(done.orders.get('f0')).toBe(PDF_MARK_MADE_RANK);
  });

  it('takes each file’s own mark a step passes, held at its own rank', () => {
    const done = MarkOrder.arrange(live, file, ['a'], 'back')!;
    expect(done.orders.get('a')).toBeLessThan(0);
    expect(done.taken).toEqual(['f0', 'f1', 'f2']);
    expect(done.orders.get('f1')).toBe(1);
  });

  it('takes only those left above the mark brought forward', () => {
    const done = MarkOrder.arrange([], file, ['f0'], 'forward')!;
    expect(done.orders.get('f0')).toBe(1.5);
    expect(done.taken).toEqual(['f0', 'f2']);
  });

  it('orders among the marks LiveDoc draws alone where the file’s own may not be taken', () => {
    expect(MarkOrder.arrange(live, [], ['a'], 'back')).toBeNull();
    expect(MarkOrder.arrange(live, [], ['c'], 'back')?.taken).toEqual([]);
  });
});
