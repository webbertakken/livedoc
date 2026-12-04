import { describe, expect, it } from 'vitest';
import { createShape } from './factories';
import { anchorPosition } from './geometry';
import { mindConnectorAnchors } from './mind-flow';
import { mindSideOf } from './mind-direction';
import { isMindTreeTidy, layoutMindTree } from './mind-layout';
import { planMindGrowth, type MindGrowthPlan } from './mind-grow';
import { mindGroupBoxes } from './mind-map-view';
import { mindNodesInOrder } from './mind-order';
import type { Element, ShapeElement } from './index';

// docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle".

const node = (
  id: string,
  parent: string | undefined,
  size: { w: number; h: number },
  extra: Partial<ShapeElement> = {},
): ShapeElement => ({
  ...createShape('mind-node', 0, 0),
  id,
  width: size.w,
  height: size.h,
  ...(parent ? { mindParentId: parent } : { mindFlow: 'round', mindSpacing: 'compact' }),
  ...extra,
});

const ROOT = { w: 230, h: 230 };
const BRANCH = { w: 230, h: 64 };
const TWIG = { w: 220, h: 44 };
const LEAF = { w: 250, h: 38 };

/** A map like the Survival one: `branches` branches, each with `twigs` sub-branches of `leaves` leaves; the
 *  counts vary a little by position so the subtrees are unequal. */
function bigMap(branches: number, twigs: number, leaves: number): Element[] {
  const els: Element[] = [node('r', undefined, ROOT)];
  for (let b = 0; b < branches; b++) {
    els.push(node(`b${b}`, 'r', BRANCH));
    const t = twigs + (b % 3) - 1;
    for (let k = 0; k < t; k++) {
      els.push(node(`b${b}t${k}`, `b${b}`, TWIG));
      const l = leaves + ((b + k) % 4) - 2;
      for (let m = 0; m < l; m++) els.push(node(`b${b}t${k}l${m}`, `b${b}t${k}`, LEAF));
    }
  }
  return els;
}

const lay = (els: Element[]): ShapeElement[] => {
  const at = layoutMindTree(els, 'r', 'round');
  return els.map((e) => ({ ...e, ...at.get(e.id) }) as ShapeElement);
};

const nodesOf = (els: Element[]) => els.filter((e): e is ShapeElement => e.type === 'shape');
const byId = (els: ShapeElement[], id: string) => els.find((e) => e.id === id)!;
const centreOf = (n: ShapeElement) => ({ x: n.x + n.width / 2, y: n.y + n.height / 2 });

function bounds(els: ShapeElement[]) {
  const x0 = Math.min(...els.map((e) => e.x));
  const x1 = Math.max(...els.map((e) => e.x + e.width));
  const y0 = Math.min(...els.map((e) => e.y));
  const y1 = Math.max(...els.map((e) => e.y + e.height));
  return { width: x1 - x0, height: y1 - y0 };
}

const overlaps = (els: ShapeElement[]) => {
  let n = 0;
  for (let i = 0; i < els.length; i++)
    for (let j = i + 1; j < els.length; j++) {
      const a = els[i]!;
      const b = els[j]!;
      if (
        a.x < b.x + b.width &&
        b.x < a.x + a.width &&
        a.y < b.y + b.height &&
        b.y < a.y + a.height
      )
        n++;
    }
  return n;
};

/** The connectors, as straight lines between the faces the map's own rule joins, each against every other box. */
function connectorsBehindBoxes(els: ShapeElement[]) {
  const behind: string[] = [];
  for (const child of els) {
    const parent = els.find((e) => e.id === child.mindParentId);
    if (!parent) continue;
    const [pa, ca] = mindConnectorAnchors(mindSideOf(els, child) ?? 'bubble', parent, child);
    const a = anchorPosition(parent, pa);
    const b = anchorPosition(child, ca);
    for (const box of els) {
      if (box.id === parent.id || box.id === child.id) continue;
      if (segmentHits(a, b, box)) behind.push(`${child.id} behind ${box.id}`);
    }
  }
  return behind;
}

function segmentHits(a: { x: number; y: number }, b: { x: number; y: number }, r: ShapeElement) {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const clips: [number, number][] = [
    [-dx, a.x - r.x],
    [dx, r.x + r.width - a.x],
    [-dy, a.y - r.y],
    [dy, r.y + r.height - a.y],
  ];
  for (const [p, q] of clips) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > t1) return false;
        t0 = Math.max(t0, t);
      } else {
        if (t < t0) return false;
        t1 = Math.min(t1, t);
      }
    }
  }
  return t0 < t1;
}

describe('layoutMindTree: round flow', () => {
  const els = lay(bigMap(13, 7, 5));

  it('keeps the root where it is', () => {
    expect(byId(els, 'r')).toMatchObject({ x: 0, y: 0 });
  });

  it('lays out a big map in a roughly square footprint, not a ribbon', () => {
    const { width, height } = bounds(els);
    expect(width / height).toBeGreaterThan(0.85);
    expect(width / height).toBeLessThan(1.18);
  });

  it('keeps every node clear of every other', () => {
    expect(overlaps(nodesOf(els))).toBe(0);
  });

  it('never draws a connector behind another box', () => {
    expect(connectorsBehindBoxes(nodesOf(els))).toEqual([]);
  });

  it('puts the branches on a ring close round the root, in the order drawn', () => {
    const root = centreOf(byId(els, 'r'));
    const angle = (id: string) => {
      const c = centreOf(byId(els, id));
      return (Math.atan2(c.y - root.y, c.x - root.x) + 3 * Math.PI) % (2 * Math.PI);
    };
    const angles = Array.from({ length: 13 }, (_, b) => angle(`b${b}`));
    // Clockwise from the west: the angle (measured from the seam) only grows.
    for (let i = 1; i < angles.length; i++) expect(angles[i]).toBeGreaterThan(angles[i - 1]!);
    const ring = Array.from({ length: 13 }, (_, b) => {
      const c = centreOf(byId(els, `b${b}`));
      return Math.hypot(c.x - root.x, c.y - root.y);
    });
    // Halfway out to their columns, which stand about 3,500 px from the root.
    expect(Math.max(...ring)).toBeLessThan(2500);
    expect(Math.min(...ring)).toBeGreaterThan(1000);
  });

  it('stands each branch about halfway between the root and its column, so the levels read evenly spaced', () => {
    const root = centreOf(byId(els, 'r'));
    for (let b = 0; b < 13; b++) {
      const branch = centreOf(byId(els, `b${b}`));
      const toRoot = Math.hypot(branch.x - root.x, branch.y - root.y);
      const toColumn = Math.min(
        ...els
          .filter((e) => e.mindParentId === `b${b}`)
          .map((e) => Math.hypot(centreOf(e).x - branch.x, centreOf(e).y - branch.y)),
      );
      expect(toRoot / toColumn).toBeGreaterThan(0.5);
      expect(toRoot / toColumn).toBeLessThan(2.2);
    }
  });

  it('grows a branch east of the root as a tree and one west of it leftward', () => {
    const root = centreOf(byId(els, 'r'));
    let east = 0;
    let west = 0;
    for (let b = 0; b < 13; b++) {
      const branch = byId(els, `b${b}`);
      const eastOfRoot = centreOf(branch).x >= root.x;
      for (let k = 0; k < 5; k++) {
        const twig = els.find((e) => e.id === `b${b}t${k}`);
        if (!twig) continue;
        if (eastOfRoot) {
          east++;
          expect(twig.x).toBeGreaterThan(branch.x + branch.width);
          for (const leaf of els.filter((e) => e.mindParentId === twig.id))
            expect(leaf.x).toBeGreaterThan(twig.x + twig.width);
        } else {
          west++;
          expect(twig.x + twig.width).toBeLessThan(branch.x);
          for (const leaf of els.filter((e) => e.mindParentId === twig.id))
            expect(leaf.x + leaf.width).toBeLessThan(twig.x);
        }
      }
    }
    expect(east).toBeGreaterThan(0);
    expect(west).toBeGreaterThan(0);
  });

  it('stacks a branch’s children top to bottom in the order drawn', () => {
    for (let b = 0; b < 13; b++) {
      const ys = els.filter((e) => e.mindParentId === `b${b}`).map((e) => e.y);
      expect(ys).toEqual([...ys].sort((p, q) => p - q));
    }
  });

  it('is a fixed point: laying out a laid-out map moves nothing', () => {
    const again = layoutMindTree(els, 'r', 'round');
    for (const e of nodesOf(els)) expect(again.get(e.id)).toEqual({ x: e.x, y: e.y });
    expect(isMindTreeTidy(els, 'r', 'round')).toBe(true);
  });

  it('reads back the order it laid out', () => {
    const written = mindNodesInOrder(els, 'r', 'round').map((n) => n.node.id);
    const expected = mindNodesInOrder(bigMap(13, 7, 5), 'r', 'round').map((n) => n.node.id);
    expect(written.filter((id) => /^b\d+$/.test(id))).toEqual(
      expected.filter((id) => /^b\d+$/.test(id)),
    );
  });

  it('never shrinks a node', () => {
    for (const e of nodesOf(els)) {
      const before = nodesOf(bigMap(13, 7, 5)).find((o) => o.id === e.id)!;
      expect([e.width, e.height]).toEqual([before.width, before.height]);
    }
  });
});

describe('layoutMindTree: round flow, small and odd maps', () => {
  it('sends a lone first branch east, its children on its far side', () => {
    const els = lay([node('r', undefined, ROOT), node('a', 'r', BRANCH), node('a1', 'a', TWIG)]);
    const root = centreOf(byId(els, 'r'));
    const a = centreOf(byId(els, 'a'));
    expect(a.x).toBeGreaterThan(root.x);
    expect(Math.abs(a.y - root.y)).toBeLessThan(120);
    expect(byId(els, 'a1').x).toBeGreaterThan(byId(els, 'a').x + BRANCH.w);
  });

  it('stands branches with nothing under them on the circle, clear of each other', () => {
    const els = lay([
      node('r', undefined, ROOT),
      ...['a', 'b', 'c', 'd', 'e', 'f'].map((id) => node(id, 'r', BRANCH)),
    ]);
    expect(overlaps(nodesOf(els))).toBe(0);
    expect(connectorsBehindBoxes(nodesOf(els))).toEqual([]);
  });

  it('gives a big branch a wider wedge than a small one', () => {
    const els = lay([
      node('r', undefined, ROOT),
      node('big', 'r', BRANCH),
      ...Array.from({ length: 12 }, (_, i) => node(`big${i}`, 'big', TWIG)),
      node('small', 'r', BRANCH),
      node('small0', 'small', TWIG),
      node('other', 'r', BRANCH),
      node('other0', 'other', TWIG),
    ]);
    const span = (id: string) => {
      const under = els.filter((e) => e.id.startsWith(id) && e.id !== id);
      return bounds(under).height;
    };
    expect(span('big')).toBeGreaterThan(span('small'));
    expect(overlaps(nodesOf(els))).toBe(0);
  });

  it('holds a hand-placed node where it stands', () => {
    const els = bigMap(5, 3, 2).map((e) =>
      e.id === 'b1t0' ? ({ ...e, x: 9000, y: 9000, mindPlaced: true } as ShapeElement) : e,
    );
    const at = layoutMindTree(els, 'r', 'round');
    expect(at.get('b1t0')).toEqual({ x: 9000, y: 9000 });
  });

  it('ignores the directions deeper nodes hold', () => {
    const plain = bigMap(5, 3, 2);
    const held = plain.map((e) =>
      e.id === 'b1t0' ? ({ ...e, mindFlow: 'downward' } as ShapeElement) : e,
    );
    expect(layoutMindTree(held, 'r', 'round')).toEqual(layoutMindTree(plain, 'r', 'round'));
  });

  it('is deterministic', () => {
    const a = layoutMindTree(bigMap(8, 5, 4), 'r', 'round');
    const b = layoutMindTree(bigMap(8, 5, 4), 'r', 'round');
    expect([...a]).toEqual([...b]);
  });

  it('keeps a map of any size near-square, clear of itself, with no connector behind a box', () => {
    for (const [b, t, l] of [
      [8, 5, 4],
      [9, 6, 4],
      [20, 5, 5],
    ] as const) {
      const laid = lay(bigMap(b, t, l));
      const { width, height } = bounds(laid);
      expect(width / height).toBeGreaterThan(0.9);
      expect(width / height).toBeLessThan(1.12);
      expect(overlaps(nodesOf(laid))).toBe(0);
      expect(connectorsBehindBoxes(nodesOf(laid))).toEqual([]);
    }
  });

  it('keeps a small map clear of itself with no connector behind a box', () => {
    for (const [b, t, l] of [
      [2, 2, 2],
      [3, 2, 2],
      [4, 3, 3],
      [5, 4, 3],
      [6, 4, 3],
    ] as const) {
      const laid = lay(bigMap(b, t, l));
      expect(overlaps(nodesOf(laid))).toBe(0);
      expect(connectorsBehindBoxes(nodesOf(laid))).toEqual([]);
    }
  });
});

describe('planMindGrowth: a round map stays round', () => {
  const apply = (els: Element[], plan: MindGrowthPlan): Element[] => {
    const moved = new Map(plan.moves.map((m) => [m.id, m]));
    const out = els.map((el) => (moved.has(el.id) ? { ...el, ...moved.get(el.id)! } : el));
    return [...out, plan.node, ...(plan.arrow ? [plan.arrow] : [])];
  };
  const tidy = () => lay(bigMap(6, 3, 3));

  it('grows a new branch from the root and lays the whole map out again, round', () => {
    const els = apply(tidy(), planMindGrowth(tidy(), 'r', 'child', { node: 'n1', arrow: 'a1' })!);
    expect(isMindTreeTidy(els, 'r', 'round')).toBe(true);
    expect(overlaps(nodesOf(els))).toBe(0);
  });

  it('grows a new child into its branch’s column, on the side the branch stands', () => {
    const before = tidy();
    const els = apply(before, planMindGrowth(before, 'b2', 'child', { node: 'n1', arrow: 'a1' })!);
    const branch = byId(nodesOf(els), 'b2');
    const added = byId(nodesOf(els), 'n1');
    const east = centreOf(branch).x >= centreOf(byId(nodesOf(els), 'r')).x;
    if (east) expect(added.x).toBeGreaterThan(branch.x + branch.width);
    else expect(added.x + added.width).toBeLessThan(branch.x);
    expect(isMindTreeTidy(els, 'r', 'round')).toBe(true);
    expect(overlaps(nodesOf(els))).toBe(0);
    expect(connectorsBehindBoxes(nodesOf(els))).toEqual([]);
  });

  it('puts a sibling right after the node Enter was pressed on, and keeps the others in order', () => {
    const before = tidy();
    const els = apply(
      before,
      planMindGrowth(before, 'b1t0', 'sibling', { node: 'n1', arrow: 'a1' })!,
    );
    const order = ['b1t0', 'n1', 'b1t1'].map((id) => byId(nodesOf(els), id).y);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(isMindTreeTidy(els, 'r', 'round')).toBe(true);
  });

  it('never moves the root', () => {
    const before = tidy();
    const root = byId(nodesOf(before), 'r');
    const els = apply(before, planMindGrowth(before, 'b0', 'child', { node: 'n1', arrow: 'a1' })!);
    expect(byId(nodesOf(els), 'r')).toMatchObject({ x: root.x, y: root.y });
  });
});

describe('layoutMindTree: round flow, nodes placed by hand', () => {
  // The map as drawn, so siblings are read from where they stand; one node is then nudged by hand.
  const drawn = lay(bigMap(5, 3, 2));
  const slot = new Map(drawn.map((e) => [e.id, { x: e.x, y: e.y }]));
  const placedAt = (id: string, by: { x: number; y: number }) =>
    drawn.map((e) => (e.id === id ? { ...e, x: e.x + by.x, y: e.y + by.y, mindPlaced: true } : e));

  it('lays the branch under a placed node out from where it stands', () => {
    const els = placedAt('b1t1', { x: 40, y: 30 });
    const at = layoutMindTree(els, 'r', 'round');
    const twig = at.get('b1t1')!;
    expect(twig).toEqual({ x: slot.get('b1t1')!.x + 40, y: slot.get('b1t1')!.y + 30 });
    const east = at.get('b1')!.x + BRANCH.w / 2 >= 0;
    const leaves = els.filter((e) => e.mindParentId === 'b1t1').map((e) => at.get(e.id)!);
    expect(leaves.length).toBeGreaterThan(0);
    for (const leaf of leaves) {
      if (east) expect(leaf.x).toBeGreaterThan(twig.x + TWIG.w);
      else expect(leaf.x + LEAF.w).toBeLessThan(twig.x);
    }
  });

  it('keeps a placed branch of the root where it stands and its column in its slot', () => {
    const at = layoutMindTree(placedAt('b2', { x: 25, y: -25 }), 'r', 'round');
    expect(at.get('b2')).toEqual({ x: slot.get('b2')!.x + 25, y: slot.get('b2')!.y - 25 });
    expect(at.get('b2t0')).toEqual(slot.get('b2t0'));
  });
});

describe('layoutMindTree: round flow, any mix of sizes', () => {
  // A small deterministic generator, so the maps are the same on every run.
  const generator = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  function randomMap(next: () => number): Element[] {
    const pick = (lo: number, span: number) => lo + Math.floor(next() * span);
    const els: Element[] = [node('r', undefined, { w: pick(100, 200), h: pick(100, 200) })];
    const hub = pick(120, 300);
    const branches = pick(2, 40);
    for (let b = 0; b < branches; b++) {
      els.push(node(`b${b}`, 'r', { w: hub, h: pick(40, 300) }));
      const twigs = Math.floor(next() * next() * 12);
      for (let k = 0; k < twigs; k++) {
        els.push(node(`b${b}k${k}`, `b${b}`, { w: pick(100, 250), h: pick(30, 40) }));
        const leaves = Math.floor(next() * 5);
        for (let m = 0; m < leaves; m++)
          els.push(node(`b${b}k${k}l${m}`, `b${b}k${k}`, { w: pick(100, 250), h: 30 }));
      }
    }
    return els;
  }

  it('never overlaps two boxes, whatever the sizes, however many branches', () => {
    const next = generator(7);
    for (let i = 0; i < 20; i++) {
      const laid = lay(randomMap(next));
      expect(overlaps(nodesOf(laid))).toBe(0);
    }
  }, 60_000);

  it('clears a hub as tall as it is wide of a root that is not round', () => {
    const laid = lay([
      node('r', undefined, { w: 167, h: 238 }),
      ...['b0', 'b1', 'b2'].map((id) => node(id, 'r', { w: 314, h: 328 })),
    ]);
    expect(overlaps(nodesOf(laid))).toBe(0);
  });
});

describe('layoutMindTree: round flow, groups and bare roots', () => {
  it('leaves a root with no branches where it is', () => {
    const at = layoutMindTree([node('r', undefined, ROOT)], 'r', 'round');
    expect([...at]).toEqual([['r', { x: 0, y: 0 }]]);
  });

  it('gives a group its frame inside its branch’s column, clear of every other node', () => {
    const els = bigMap(6, 4, 2).map((e) =>
      e.id === 'b0t0' || e.id === 'b0t1' ? ({ ...e, mindGroup: 'g' } as ShapeElement) : e,
    );
    const laid = layoutMindTree(els, 'r', 'round');
    const after = els.map((e) => ({ ...e, ...laid.get(e.id) }) as ShapeElement);
    const [box] = mindGroupBoxes(after);
    expect(box).toBeDefined();
    const inside = (n: ShapeElement) =>
      n.x < box!.x + box!.width &&
      box!.x < n.x + n.width &&
      n.y < box!.y + box!.height &&
      box!.y < n.y + n.height;
    const strangers = nodesOf(after).filter((n) => inside(n) && !['b0t0', 'b0t1'].includes(n.id));
    // Only the two members, their own leaves and the group's own branch may share its frame.
    for (const n of strangers) expect(n.id.startsWith('b0t')).toBe(true);
    expect(overlaps(nodesOf(after))).toBe(0);
  });

  it('lays the branch under a placed node of a west column out leftward', () => {
    const drawn = lay(bigMap(6, 3, 2));
    const west = drawn.find(
      (e) =>
        /^b\dt\d$/.test(e.id) && centreOf(e).x < 0 && drawn.some((c) => c.mindParentId === e.id),
    )!;
    const els = drawn.map((e) => (e.id === west.id ? { ...e, x: e.x + 40, mindPlaced: true } : e));
    const at = layoutMindTree(els, 'r', 'round');
    const leaf = els.find((e) => e.mindParentId === west.id)!;
    expect(at.get(leaf.id)!.x + LEAF.w).toBeLessThan(west.x + 40);
  });
});
