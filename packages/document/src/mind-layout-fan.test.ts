import { describe, expect, it } from 'vitest';
import { planMindGrowth, type MindGrowthPlan } from './mind-grow';
import { isMindTreeTidy, layoutMindTree } from './mind-layout';
import {
  BRANCH,
  LEAF,
  ROOT,
  TWIG,
  bigMap,
  bounds,
  byId,
  centreOf,
  connectorsBehindBoxes,
  density,
  distance,
  lay,
  node,
  overlaps,
} from './mind-layout-fan-kit';
import { mindNodesInOrder } from './mind-order';
import type { Element, ShapeElement } from './index';

// docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle".

describe('layoutMindTree: round flow, a big map', () => {
  const els = lay(bigMap(13, 7, 5));

  it('keeps the root where it is', () => {
    expect(byId(els, 'r')).toMatchObject({ x: 0, y: 0 });
  });

  it('lays a big map out about as wide as it is tall', () => {
    const { width, height } = bounds(els);
    expect(width / height).toBeGreaterThan(0.85);
    expect(width / height).toBeLessThan(1.18);
  });

  it('fills its circle with ideas, not lines', () => {
    // Fanned sprigs take more room than stacked columns; this holds the fill the fans reach today.
    expect(density(els)).toBeGreaterThan(0.065);
  });

  it('keeps every node clear of every other', () => {
    expect(overlaps(els)).toBe(0);
  });

  it('never draws a connector behind another box', () => {
    expect(connectorsBehindBoxes(els)).toEqual([]);
  });

  it('makes each branch the centre of its own flower: its children nearer it than any other branch', () => {
    for (let b = 0; b < 13; b++) {
      for (const child of els.filter((e) => e.mindParentId === `b${b}`)) {
        const own = distance(child, byId(els, `b${b}`));
        for (let o = 0; o < 13; o++) {
          if (o !== b) expect(own).toBeLessThan(distance(child, byId(els, `b${o}`)));
        }
      }
    }
  });

  it('fans every deeper node’s children away from its own parent', () => {
    const angle = (from: ShapeElement, to: ShapeElement) =>
      Math.atan2(centreOf(to).y - centreOf(from).y, centreOf(to).x - centreOf(from).x);
    for (const child of els.filter((e) => /^b\d+t\d+l\d+$/.test(e.id))) {
      const parent = byId(els, child.mindParentId!);
      const grand = byId(els, parent.mindParentId!);
      const off = Math.abs(
        ((angle(parent, child) - angle(grand, parent) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI,
      );
      // Within the fan either side of the direction away from the parent, and the half step a plan stands in for.
      expect(off).toBeLessThan(1.3 + Math.PI / 36 + 0.01);
    }
  });

  it('reads back in the order it was drawn: branches round the root, children round their branch', () => {
    const drawn = mindNodesInOrder(bigMap(13, 7, 5), 'r', 'round').map((n) => n.node.id);
    const laid = mindNodesInOrder(els, 'r', 'round').map((n) => n.node.id);
    expect(laid).toEqual(drawn);
  });

  it('is a fixed point: laying out a laid-out map moves nothing', () => {
    const again = layoutMindTree(els, 'r', 'round');
    for (const e of els) expect(again.get(e.id)).toEqual({ x: e.x, y: e.y });
    expect(isMindTreeTidy(els, 'r', 'round')).toBe(true);
  });

  it('never resizes a node', () => {
    const before = bigMap(13, 7, 5) as ShapeElement[];
    for (const e of els) {
      const was = before.find((o) => o.id === e.id)!;
      expect([e.width, e.height]).toEqual([was.width, was.height]);
    }
  });
});

describe('layoutMindTree: round flow, small and odd maps', () => {
  it('leaves a root with no branches where it is', () => {
    const at = layoutMindTree([node('r', undefined, ROOT)], 'r', 'round');
    expect([...at]).toEqual([['r', { x: 0, y: 0 }]]);
  });

  it('sends a lone first branch east of the root', () => {
    const els = lay([node('r', undefined, ROOT), node('a', 'r', BRANCH), node('a1', 'a', TWIG)]);
    expect(centreOf(byId(els, 'a')).x).toBeGreaterThan(centreOf(byId(els, 'r')).x);
    expect(overlaps(els)).toBe(0);
  });

  it('stands branches with no children round the root, clear of each other', () => {
    const els = lay([
      node('r', undefined, ROOT),
      ...['a', 'b', 'c', 'd', 'e', 'f'].map((id) => node(id, 'r', BRANCH)),
    ]);
    expect(overlaps(els)).toBe(0);
    expect(connectorsBehindBoxes(els)).toEqual([]);
  });

  it('keeps maps of every size clear of themselves, with no connector behind a box', () => {
    for (const [b, t, l] of [
      [2, 2, 2],
      [4, 3, 3],
      [6, 4, 3],
      [9, 6, 4],
    ] as const) {
      const laid = lay(bigMap(b, t, l));
      expect(overlaps(laid)).toBe(0);
      expect(connectorsBehindBoxes(laid)).toEqual([]);
    }
  });

  it('ignores the directions nodes below the root hold', () => {
    const plain = bigMap(5, 3, 2);
    const held = plain.map((e) => (e.id === 'b1t0' ? { ...e, mindFlow: 'downward' as const } : e));
    expect(layoutMindTree(held, 'r', 'round')).toEqual(layoutMindTree(plain, 'r', 'round'));
  });

  it('is deterministic', () => {
    expect([...layoutMindTree(bigMap(8, 5, 4), 'r', 'round')]).toEqual([
      ...layoutMindTree(bigMap(8, 5, 4), 'r', 'round'),
    ]);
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
    const branches = pick(2, 14);
    for (let b = 0; b < branches; b++) {
      els.push(node(`b${b}`, 'r', { w: pick(120, 200), h: pick(40, 120) }));
      const twigs = Math.floor(next() * next() * 10);
      for (let k = 0; k < twigs; k++) {
        els.push(node(`b${b}k${k}`, `b${b}`, { w: pick(100, 250), h: pick(30, 40) }));
        const leaves = Math.floor(next() * 5);
        for (let m = 0; m < leaves; m++)
          els.push(node(`b${b}k${k}l${m}`, `b${b}k${k}`, { w: pick(100, 250), h: 30 }));
      }
    }
    return els;
  }

  it('never overlaps two boxes nor draws a connector behind one, whatever the sizes', () => {
    const next = generator(7);
    for (let i = 0; i < 12; i++) {
      const laid = lay(randomMap(next));
      expect(overlaps(laid)).toBe(0);
      expect(connectorsBehindBoxes(laid)).toEqual([]);
    }
  }, 60_000);
});

describe('layoutMindTree: round flow, nodes placed by hand', () => {
  const drawn = lay(bigMap(5, 3, 2));
  const placedAt = (id: string, by: { x: number; y: number }) =>
    drawn.map((e) => (e.id === id ? { ...e, x: e.x + by.x, y: e.y + by.y, mindPlaced: true } : e));

  it('keeps a placed node where it stands, and fans what is under it from there', () => {
    const twig = drawn.find(
      (e) => /^b\dt\d$/.test(e.id) && drawn.some((c) => c.mindParentId === e.id),
    )!;
    const els = placedAt(twig.id, { x: 40, y: 30 });
    const at = layoutMindTree(els, 'r', 'round');
    expect(at.get(twig.id)).toEqual({ x: twig.x + 40, y: twig.y + 30 });
    const moved = { ...twig, x: twig.x + 40, y: twig.y + 30 };
    for (const leaf of els.filter((e) => e.mindParentId === twig.id)) {
      const p = { ...leaf, ...at.get(leaf.id) };
      // Each leaf stands by its moved parent: nearer it than the parent's own branch.
      expect(distance(p, moved)).toBeLessThan(distance(p, byId(drawn, twig.mindParentId!)));
    }
  });

  it('keeps a placed branch where it stands, and fans its children from there', () => {
    const at = layoutMindTree(placedAt('b2', { x: 25, y: -25 }), 'r', 'round');
    const moved = {
      ...byId(drawn, 'b2'),
      x: byId(drawn, 'b2').x + 25,
      y: byId(drawn, 'b2').y - 25,
    };
    expect(at.get('b2')).toEqual({ x: moved.x, y: moved.y });
    const kid = { ...byId(drawn, 'b2t0'), ...at.get('b2t0') };
    expect(distance(kid, moved)).toBeLessThan(distance(kid, byId(drawn, 'b1')));
  });
});

describe('planMindGrowth: a round map stays round', () => {
  const apply = (els: Element[], plan: MindGrowthPlan): Element[] => {
    const moved = new Map(plan.moves.map((m) => [m.id, m]));
    const out = els.map((el) => (moved.has(el.id) ? { ...el, ...moved.get(el.id)! } : el));
    return [...out, plan.node, ...(plan.arrow ? [plan.arrow] : [])];
  };
  const tidy = () => lay(bigMap(6, 3, 3));
  const shapes = (els: Element[]) => els.filter((e): e is ShapeElement => e.type === 'shape');

  it('grows a new branch from the root and lays the whole map out again, tidy', () => {
    const els = apply(tidy(), planMindGrowth(tidy(), 'r', 'child', { node: 'n1', arrow: 'a1' })!);
    expect(isMindTreeTidy(els, 'r', 'round')).toBe(true);
    expect(overlaps(shapes(els))).toBe(0);
  });

  it('grows a new child into its branch’s flower', () => {
    const before = tidy();
    const els = apply(before, planMindGrowth(before, 'b2', 'child', { node: 'n1', arrow: 'a1' })!);
    const added = byId(shapes(els), 'n1');
    for (let o = 0; o < 6; o++) {
      if (o !== 2)
        expect(distance(added, byId(shapes(els), 'b2'))).toBeLessThan(
          distance(added, byId(shapes(els), `b${o}`)),
        );
    }
    expect(isMindTreeTidy(els, 'r', 'round')).toBe(true);
    expect(overlaps(shapes(els))).toBe(0);
    expect(connectorsBehindBoxes(shapes(els))).toEqual([]);
  });

  it('puts a sibling right after the node Enter was pressed on, round its branch', () => {
    const before = tidy();
    const els = apply(
      before,
      planMindGrowth(before, 'b1t0', 'sibling', { node: 'n1', arrow: 'a1' })!,
    );
    const kids = mindNodesInOrder(els, 'r', 'round')
      .filter((n) => n.node.mindParentId === 'b1')
      .map((n) => n.node.id);
    expect(kids.indexOf('n1')).toBe(kids.indexOf('b1t0') + 1);
    expect(isMindTreeTidy(els, 'r', 'round')).toBe(true);
  });

  it('never moves the root', () => {
    const before = tidy();
    const root = byId(before, 'r');
    const els = apply(before, planMindGrowth(before, 'b0', 'child', { node: 'n1', arrow: 'a1' })!);
    expect(byId(shapes(els), 'r')).toMatchObject({ x: root.x, y: root.y });
  });
});

describe('layoutMindTree: round flow, the same everywhere', () => {
  // The search branches on its comparisons, so a last-digit difference in an engine's trigonometry once laid a map out
  // differently in V8 (the editor) than in JavaScriptCore, and the editor found every map untidy. This fingerprint
  // was taken under bun (JavaScriptCore); vitest runs it under Node (V8).
  it('lays a map out to the same pixels in every engine', () => {
    const els: Element[] = [node('r', undefined, ROOT)];
    for (let b = 0; b < 9; b++) {
      els.push(node(`b${b}`, 'r', BRANCH));
      for (let k = 0; k < 4 + (b % 3); k++) {
        els.push(node(`b${b}t${k}`, `b${b}`, TWIG));
        for (let m = 0; m < 2 + ((b + k) % 4); m++)
          els.push(node(`b${b}t${k}l${m}`, `b${b}t${k}`, LEAF));
      }
    }
    const at = layoutMindTree(els, 'r', 'round');
    let hash = 2166136261;
    for (const [id, p] of [...at].sort(([a], [b]) => (a < b ? -1 : 1))) {
      for (const ch of `${id}:${p.x},${p.y};`)
        hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
    }
    expect([at.size, hash]).toEqual([212, 3069115881]);
  });
});
