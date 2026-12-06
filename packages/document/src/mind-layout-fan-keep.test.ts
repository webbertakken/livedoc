import { describe, expect, it } from 'vitest';
import { relayoutAfterRemoval } from './mind-connect';
import { applyMindMoves, planMindGrowth, planMindTidy, type MindGrowthPlan } from './mind-grow';
import { isMindTreeTidy, layoutMindTree } from './mind-layout';
import { bigMap, byId, connectorsBehindBoxes, lay, overlaps } from './mind-layout-fan-kit';
import { mindNodesInOrder } from './mind-order';
import { buildMindTemplate } from './mind-template';
import type { Element, ShapeElement } from './index';

// docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle", "Growth keeps the branches where they
// stand" and D718.

const apply = (els: Element[], plan: MindGrowthPlan): Element[] => [
  ...applyMindMoves(els, plan.moves, plan.reanchored),
  plan.node,
  ...(plan.arrow ? [plan.arrow] : []),
];
const shapes = (els: Element[]) => els.filter((e): e is ShapeElement => e.type === 'shape');
const grow = (els: Element[], from: string, kind: 'child' | 'sibling') =>
  apply(els, planMindGrowth(els, from, kind, { node: 'n1', arrow: 'a1' })!);
/** The nodes of `before` still in `after` but drawn somewhere else. */
const movedBetween = (before: Element[], after: Element[]) =>
  shapes(before)
    .filter((e) => {
      const now = byId(shapes(after), e.id);
      return !!now && (now.x !== e.x || now.y !== e.y);
    })
    .map((e) => e.id);
const branchesOf = (els: Element[]) =>
  shapes(els)
    .filter((e) => e.mindParentId === 'r')
    .map((e) => e.id);

describe('planMindGrowth: a round map keeps its branches where they stand', () => {
  // Thirteen branches in two ranks, some flowers held to the plan for the next direction as they were placed.
  const ranked = lay(bigMap(13, 7, 5));
  const small = lay(bigMap(6, 3, 3));

  it('keeps every node where it stands when Tab grows a new branch from the root', () => {
    const els = grow(ranked, 'r', 'child');
    expect(movedBetween(ranked, els)).toEqual([]);
    expect(overlaps(shapes(els))).toBe(0);
    expect(connectorsBehindBoxes(shapes(els))).toEqual([]);
    expect(isMindTreeTidy(els, 'r', 'round')).toBe(true);
  });

  it('keeps every node where it stands when Enter adds a branch, the new one read right after', () => {
    const els = grow(ranked, 'b4', 'sibling');
    expect(movedBetween(ranked, els)).toEqual([]);
    const order = mindNodesInOrder(els, 'r', 'round')
      .filter((n) => n.node.mindParentId === 'r')
      .map((n) => n.node.id);
    expect(order.indexOf('n1')).toBe(order.indexOf('b4') + 1);
    expect(overlaps(shapes(els))).toBe(0);
    expect(isMindTreeTidy(els, 'r', 'round')).toBe(true);
  });

  it('keeps every branch where it stands when a leaf grows under a twig', () => {
    const els = grow(small, 'b0t0', 'child');
    expect(movedBetween(small, els).filter((id) => branchesOf(small).includes(id))).toEqual([]);
    expect(overlaps(shapes(els))).toBe(0);
    expect(isMindTreeTidy(els, 'r', 'round')).toBe(true);
  });

  it('moves no branch but the one whose flower grew', () => {
    const els = grow(small, 'b3', 'child');
    const moved = movedBetween(small, els).filter((id) => branchesOf(small).includes(id));
    expect(moved.filter((id) => id !== 'b3')).toEqual([]);
    expect(overlaps(shapes(els))).toBe(0);
    expect(connectorsBehindBoxes(shapes(els))).toEqual([]);
    expect(isMindTreeTidy(els, 'r', 'round')).toBe(true);
  });

  it('keeps every other branch where it stands when a leaf is deleted', () => {
    const after = relayoutAfterRemoval(
      small,
      small.filter((e) => e.id !== 'b2t0l0'),
    );
    const others = branchesOf(small).filter((id) => id !== 'b2');
    expect(movedBetween(small, after).filter((id) => others.includes(id))).toEqual([]);
    expect(isMindTreeTidy(after, 'r', 'round')).toBe(true);
  });
});

describe('planMindTidy: a round map placed afresh', () => {
  it('lays a grown map out as a new map of the same nodes is laid out', () => {
    const grown = grow(lay(bigMap(6, 3, 3)), 'b3', 'child');
    const plan = planMindTidy(grown, 'r')!;
    const tidied = applyMindMoves(grown, plan.moves, plan.reanchored);
    const fresh = layoutMindTree(grown, 'r', 'round', undefined, 'round', undefined, true);
    for (const e of shapes(tidied))
      if (fresh.has(e.id)) expect(fresh.get(e.id)).toEqual({ x: e.x, y: e.y });
  });

  it('lays a map in any other flow out as laying it out again does', () => {
    const tree = bigMap(4, 2, 2).map((e) =>
      e.id === 'r' ? { ...(e as ShapeElement), mindFlow: 'balanced' as const } : e,
    );
    const drawn = applyMindMoves(tree, planMindTidy(tree, 'r')!.moves);
    expect(planMindTidy(drawn, 'r')!.moves).toEqual([]);
  });
});

describe('buildMindTemplate: a round map with no places yet', () => {
  it('places its branches afresh, round the root', () => {
    const look = { width: 200, height: 60 };
    const leaf = (label: string) => ({ label, look });
    const els = buildMindTemplate(
      { label: 'Root', look, children: [leaf('A'), leaf('B'), leaf('C')] },
      'round',
      0,
      0,
    );
    expect(overlaps(shapes(els))).toBe(0);
    const root = shapes(els).find((e) => !e.mindParentId)!;
    expect(isMindTreeTidy(els, root.id, 'round')).toBe(true);
  });
});
