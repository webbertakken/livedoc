import { describe, expect, it } from 'vitest';
import { blocksOf, startsOf } from './LazyGroups';

describe('blocksOf', () => {
  it('cuts a long group into blocks, in order, losing none', () => {
    const items = Array.from({ length: 100 }, (_, i) => i);
    const blocks = blocksOf('march', items, { size: 48, start: 7 });
    expect(blocks.map((b) => b.items.length)).toEqual([48, 48, 4]);
    expect(blocks.flatMap((b) => b.items)).toEqual(items);
    expect(blocks.map((b) => [b.key, b.start])).toEqual([
      ['march:0', 7],
      ['march:1', 55],
      ['march:2', 103],
    ]);
  });
});

describe('startsOf', () => {
  it('says where each group begins in the whole list', () => {
    expect(startsOf([{ items: [1, 2] }, { items: [] }, { items: [3] }])).toEqual([0, 2, 2]);
  });
});
