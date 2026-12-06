import { describe, expect, it } from 'vitest';
import { nearReach } from './mind-fan-body';
import { mindGaps } from './mind-flow';
import { applyMindMoves, planMindGrowth } from './mind-grow';
import { layoutMindTree } from './mind-layout';
import { HUB_FANS } from './mind-layout-fan';
import {
  BRANCH,
  LEAF,
  ROOT,
  TWIG,
  backRank,
  bigMap,
  byId,
  centreOf,
  connectorsBehindBoxes,
  cornersOf,
  hubDistances,
  lay,
  node,
  outlineOf,
  overlaps,
  rootLinesThroughFlowers,
} from './mind-layout-fan-kit';
import { mindNodesInOrder } from './mind-order';
import type { Element, ShapeElement } from './index';

// docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle": the root's branches in two ranks, the
// line from the root that crosses no other branch's flower, and the fans that may keep a side open.

describe('layoutMindTree: round flow, the root’s branches in two ranks', () => {
  const els = lay(bigMap(13, 7, 5));
  const far = hubDistances(els, 13);
  const backs = backRank(far);
  const fronts = far.flatMap((_, i) => (backs.includes(i) ? [] : [i]));

  it('folds thirteen branches into two ranks: about every second one behind, no two of them neighbours', () => {
    expect(backs.length).toBeGreaterThanOrEqual(5);
    for (const b of backs) expect(backs).not.toContain((b + 1) % 13);
    // Two ranks, not a spread: every back branch stands further out than every front one.
    expect(Math.min(...backs.map((b) => far[b]!))).toBeGreaterThan(
      Math.max(...fronts.map((f) => far[f]!)),
    );
  });

  it('stands the front branches round one clearing: each reaches as near the root as the others', () => {
    const root = centreOf(byId(els, 'r'));
    const clear = mindGaps('compact').sibling / 2;
    const nearest = fronts.map((f) => {
      const hub = centreOf(byId(els, `b${f}`));
      const outline = outlineOf(els, `b${f}`, clear).map((p) => ({
        x: p.x - hub.x,
        y: p.y - hub.y,
      }));
      const angle = Math.atan2(hub.y - root.y, hub.x - root.x);
      return far[f]! - nearReach(outline, angle);
    });
    // A pixel of rounding either way; a branch whose own line needs it may stand a step or two further out.
    expect(Math.max(...nearest) - Math.min(...nearest)).toBeLessThan(18);
  });

  it('runs no line from the root through another branch’s flower', () => {
    expect(rootLinesThroughFlowers(els)).toEqual([]);
  });

  it('takes less room than one ring of the same flowers would', () => {
    // The ring thirteen such flowers stand on reaches the sum of their breadths round: here about a fifth further.
    const reach = Math.max(
      ...els.flatMap((e) => cornersOf(e)).map((p) => Math.hypot(p.x - 115, p.y - 115)),
    );
    const breadths = Array.from({ length: 13 }, (_, b) => {
      const hub = centreOf(byId(els, `b${b}`));
      return (
        2 * Math.max(...outlineOf(els, `b${b}`).map((p) => Math.hypot(p.x - hub.x, p.y - hub.y)))
      );
    });
    const ring = breadths.reduce((s, w) => s + w, 0) / (2 * Math.PI) + Math.max(...breadths) / 2;
    expect(reach).toBeLessThan(ring * 0.9);
  });
});

describe('layoutMindTree: round flow, few branches', () => {
  it('stands two like branches opposite each other', () => {
    const els = lay([node('r', undefined, ROOT), node('a', 'r', BRANCH), node('b', 'r', BRANCH)]);
    const root = centreOf(byId(els, 'r'));
    const a = centreOf(byId(els, 'a'));
    const b = centreOf(byId(els, 'b'));
    expect(a.x - root.x).toBeCloseTo(-(b.x - root.x), 0);
    expect(a.y - root.y).toBeCloseTo(-(b.y - root.y), 0);
    // The first a quarter turn clockwise from the seam on the west side: above the root.
    expect(a.y).toBeLessThan(root.y);
  });

  it('keeps a handful of like branches in one rank, round one clearing no smaller than the root needs', () => {
    const like: Element[] = [node('r', undefined, ROOT)];
    for (let b = 0; b < 5; b++) {
      like.push(node(`b${b}`, 'r', BRANCH));
      for (let k = 0; k < 2; k++) {
        like.push(node(`b${b}t${k}`, `b${b}`, TWIG));
        for (let m = 0; m < 2; m++) like.push(node(`b${b}t${k}l${m}`, `b${b}t${k}`, LEAF));
      }
    }
    const els = lay(like);
    const far = hubDistances(els, 5);
    const root = centreOf(byId(els, 'r'));
    const gaps = mindGaps('compact');
    const least = Math.hypot(ROOT.w, ROOT.h) / 2 + Math.SQRT2 * gaps.child;
    const clearings = far.map((d, b) => {
      const hub = centreOf(byId(els, `b${b}`));
      const outline = outlineOf(els, `b${b}`, gaps.sibling / 2).map((p) => ({
        x: p.x - hub.x,
        y: p.y - hub.y,
      }));
      return d - nearReach(outline, Math.atan2(hub.y - root.y, hub.x - root.x));
    });
    // A pixel of rounding either way; a branch whose own line needs it may stand a step or two further out.
    expect(Math.min(...clearings)).toBeGreaterThan(least - 1.5);
    expect(Math.max(...clearings) - Math.min(...clearings)).toBeLessThan(18);
    expect(overlaps(els)).toBe(0);
    expect(connectorsBehindBoxes(els)).toEqual([]);
    expect(rootLinesThroughFlowers(els)).toEqual([]);
  });
});

describe('layoutMindTree: round flow, branches with turn to spare', () => {
  it('stands three bare branches against the root’s own circle, the turn left over shared between them', () => {
    const els = lay([
      node('r', undefined, ROOT),
      ...[0, 1, 2].map((b) => node(`b${b}`, 'r', BRANCH)),
    ]);
    const root = centreOf(byId(els, 'r'));
    const gaps = mindGaps('compact');
    const least = Math.hypot(ROOT.w, ROOT.h) / 2 + Math.SQRT2 * gaps.child;
    const turns = [0, 1, 2].map((b) => {
      const hub = centreOf(byId(els, `b${b}`));
      const angle = Math.atan2(hub.y - root.y, hub.x - root.x);
      const outline = outlineOf(els, `b${b}`, gaps.sibling / 2).map((p) => ({
        x: p.x - hub.x,
        y: p.y - hub.y,
      }));
      expect(Math.hypot(hub.x - root.x, hub.y - root.y) - nearReach(outline, angle)).toBeCloseTo(
        least,
        0,
      );
      return (angle + Math.PI) % (2 * Math.PI);
    });
    // In reading order from the seam on the west side, and none of them near it.
    expect(turns[0]).toBeGreaterThan(0.3);
    expect(turns[1]).toBeGreaterThan(turns[0]! + 1);
    expect(turns[2]).toBeGreaterThan(turns[1]! + 1);
    expect(turns[2]).toBeLessThan(2 * Math.PI - 0.3);
  });
});

describe('layoutMindTree: round flow, fans with an open side', () => {
  // The fans a front and a back branch may take (HUB_FANS): a front branch its far side open, a back branch its near.
  const open = Math.PI / 4;
  const withOpenFans = <T>(run: () => T): T => {
    const was = { front: { ...HUB_FANS.front }, back: { ...HUB_FANS.back } };
    Object.assign(HUB_FANS.front, { open });
    Object.assign(HUB_FANS.back, { corridor: open });
    try {
      return run();
    } finally {
      Object.assign(HUB_FANS.front, was.front);
      Object.assign(HUB_FANS.back, was.back);
    }
  };
  const angle = (from: ShapeElement, to: ShapeElement) =>
    Math.atan2(centreOf(to).y - centreOf(from).y, centreOf(to).x - centreOf(from).x);
  const off = (a: number, b: number) => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
  // Laid out once with the fans open, laid out again as drawn, and grown by a new branch, for every test below.
  const { els, again, grown } = withOpenFans(() => {
    const laid = lay(bigMap(13, 7, 5));
    const plan = planMindGrowth(laid, 'r', 'child', { node: 'n1', arrow: 'a1' })!;
    return {
      els: laid,
      again: layoutMindTree(laid, 'r', 'round'),
      grown: applyMindMoves(laid, plan.moves),
    };
  });

  it('keeps every rule: nothing overlaps, no line behind a box or through a flower, a fixed point', () => {
    expect(overlaps(els)).toBe(0);
    expect(connectorsBehindBoxes(els)).toEqual([]);
    expect(rootLinesThroughFlowers(els)).toEqual([]);
    for (const e of els) expect(again.get(e.id)).toEqual({ x: e.x, y: e.y });
    const drawn = mindNodesInOrder(bigMap(13, 7, 5), 'r', 'round').map((n) => n.node.id);
    expect(mindNodesInOrder(els, 'r', 'round').map((n) => n.node.id)).toEqual(drawn);
  });

  // docs/specs/009-elements/mind-node.md "Growth keeps the branches where they stand", D719.
  it('keeps every node where it stands when Tab grows a new branch, each flower kept as the kind it was drawn', () => {
    for (const e of els)
      expect(byId(grown as ShapeElement[], e.id)).toMatchObject({ x: e.x, y: e.y });
  });

  it('turns a front branch’s children from the branch behind it, and a back branch’s from the root', () => {
    const root = byId(els, 'r');
    const backs = backRank(hubDistances(els, 13));
    // A plan stands in for a little either side of its direction, so the open side is read with that much play.
    const play = 0.15 + 0.02;
    for (let b = 0; b < 13; b++) {
      const hub = byId(els, `b${b}`);
      const outward = angle(root, hub);
      const beside = backs.includes((b + 12) % 13) || backs.includes((b + 1) % 13);
      for (const child of els.filter((e) => e.mindParentId === hub.id)) {
        const towards = angle(hub, child);
        if (backs.includes(b)) expect(off(towards, outward + Math.PI)).toBeGreaterThan(open - play);
        else if (beside) expect(off(towards, outward)).toBeGreaterThan(open - play);
      }
    }
  });
});
