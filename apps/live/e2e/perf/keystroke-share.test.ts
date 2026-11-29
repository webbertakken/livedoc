import { describe, expect, it } from 'vitest';
import { slowestOfShare } from './keystroke-share';

describe('slowestOfShare', () => {
  const sixty = (within: number) => [
    ...Array<number>(within).fill(16),
    ...Array<number>(60 - within).fill(24),
  ];

  it('reads three in four within a frame when 45 of 60 are', () => {
    expect(slowestOfShare(sixty(45), 0.75)).toBe(16);
  });

  it('reads past a frame when only 44 of 60 are', () => {
    expect(slowestOfShare(sixty(44), 0.75)).toBe(24);
  });

  it('reads the slowest of all for the whole share, whatever the order', () => {
    expect(slowestOfShare([40, 8, 16], 1)).toBe(40);
  });

  it('reads nothing of nothing', () => {
    expect(slowestOfShare([], 0.75)).toBe(0);
  });
});
