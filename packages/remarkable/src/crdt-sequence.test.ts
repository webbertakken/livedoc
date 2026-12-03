import { describe, expect, it } from 'vitest';
import { orderCrdtItems, type CrdtItem } from './crdt-sequence';

const id = (part1: number, part2: number) => ({ part1, part2 });
const item = (
  at: [number, number],
  left: [number, number],
  right: [number, number],
): CrdtItem<string> => ({
  id: id(...at),
  left: id(...left),
  right: id(...right),
  deletedLength: 0,
  value: `${at[0]}.${at[1]}`,
});
const values = (items: CrdtItem<string>[]) => orderCrdtItems(items).map((i) => i.value);

describe('orderCrdtItems', () => {
  it('orders by left and right links, not by the order given', () => {
    const a = item([1, 1], [0, 0], [1, 2]);
    const b = item([1, 2], [1, 1], [1, 3]);
    const c = item([1, 3], [1, 2], [0, 0]);
    expect(values([c, a, b])).toEqual(['1.1', '1.2', '1.3']);
  });

  it('puts concurrent inserts of the higher author first, then the lower counter', () => {
    const a = item([1, 1], [0, 0], [1, 9]);
    const z = item([1, 9], [1, 1], [0, 0]);
    const fromDesktop = item([1, 5], [1, 1], [1, 9]);
    const fromTablet = item([2, 7], [1, 1], [1, 9]);
    const fromTabletToo = item([2, 3], [1, 1], [1, 9]);
    expect(values([a, z, fromDesktop, fromTablet, fromTabletToo])).toEqual([
      '1.1',
      '2.3',
      '2.7',
      '1.5',
      '1.9',
    ]);
  });

  it('reads a link to an item not in the sequence as its start or end', () => {
    const a = item([1, 4], [9, 9], [1, 5]);
    const b = item([1, 5], [1, 4], [8, 8]);
    expect(values([b, a])).toEqual(['1.4', '1.5']);
  });

  it('keeps every item of a sequence with many concurrent ones in a deterministic order', () => {
    const items = [5, 3, 9, 1, 7, 2, 8].map((n) => item([1, n], [0, 0], [0, 0]));
    expect(values(items)).toEqual(['1.1', '1.2', '1.3', '1.5', '1.7', '1.8', '1.9']);
  });

  it('refuses a cycle', () => {
    const a = item([1, 1], [1, 2], [0, 0]);
    const b = item([1, 2], [1, 1], [0, 0]);
    expect(() => orderCrdtItems([a, b])).toThrow('cycle');
  });

  it('orders nothing as nothing', () => {
    expect(orderCrdtItems([])).toEqual([]);
  });
});
