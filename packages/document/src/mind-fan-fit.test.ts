import { describe, expect, it } from 'vitest';
import { angleAt, fits, roomIn, turnAt, type Cluster, type Sector } from './mind-fan-fit';
import { centredBox } from './mind-flower-geometry';
import { createShape } from './factories';
import { mindGaps } from './mind-flow';

// docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle": where a node's children may stand, and
// what a child clears before it stands there.

describe('a sector with an open part', () => {
  const sector: Sector = { start: 1, span: 4, incoming: [], open: { at: 1.5, span: 1 } };

  it('has room for children everywhere but its open part', () => {
    expect(roomIn(sector)).toBe(3);
    expect(roomIn({ start: 1, span: 4, incoming: [] })).toBe(4);
  });

  it('passes over the open part, so children keep their order either side of it', () => {
    expect(angleAt(sector, 1)).toBe(2);
    expect(angleAt(sector, 1.5)).toBe(2.5);
    expect(angleAt(sector, 1.6)).toBeCloseTo(3.6, 12);
    expect(angleAt(sector, 3)).toBe(5);
  });

  it('reads a direction back as the turn into its room', () => {
    for (const turn of [0, 0.7, 1.5, 1.6, 2.9]) {
      expect(turnAt(sector, angleAt(sector, turn))).toBeCloseTo(turn, 12);
    }
  });
});

describe('fits', () => {
  const gaps = mindGaps('compact');
  const own = centredBox({ x: 0, y: 0 }, 200, 60);
  const leaf: Cluster = (() => {
    const box = centredBox({ x: 0, y: 0 }, 100, 40);
    return {
      node: createShape('mind-node', 0, 0),
      boxes: [box],
      lines: [],
      reach: Math.hypot(50, 20),
      bounds: box,
      children: [],
    };
  })();

  it('stands a child clear of its parent', () => {
    expect(fits(leaf, { x: 300, y: 0 }, own, [], [], gaps)).toBe(true);
    expect(fits(leaf, { x: 120, y: 0 }, own, [], [], gaps)).toBe(false);
  });

  it('keeps every line that may come in to the parent clear', () => {
    const incoming = [{ from: { x: 0, y: 0 }, to: { x: 1000, y: 0 } }];
    expect(fits(leaf, { x: 300, y: 0 }, own, incoming, [], gaps)).toBe(false);
    expect(fits(leaf, { x: 300, y: 200 }, own, incoming, [], gaps)).toBe(true);
  });
});
