import { describe, expect, it } from 'vitest';
import { createShape } from './factories';
import { anchorPosition } from './geometry';
import { crossesHull, hullOf, nearReach } from './mind-fan-body';
import { mindConnectorAnchors, mindGaps } from './mind-flow';
import { mindSideOf } from './mind-direction';
import { planMindGrowth, type MindGrowthPlan } from './mind-grow';
import { isMindTreeTidy, layoutMindTree } from './mind-layout';
import { HUB_FANS } from './mind-layout-fan';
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

/** A map like the Survival one: `branches` branches, each with about `twigs` children of about `leaves` leaves, the
 *  counts varying by position so the branches differ in size. */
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

const byId = (els: ShapeElement[], id: string) => els.find((e) => e.id === id)!;
const centreOf = (n: ShapeElement) => ({ x: n.x + n.width / 2, y: n.y + n.height / 2 });
const distance = (a: ShapeElement, b: ShapeElement) =>
  Math.hypot(centreOf(a).x - centreOf(b).x, centreOf(a).y - centreOf(b).y);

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

/** Every connector, straight between the faces the map's own rule joins, against every other box. */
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

const cornersOf = (e: ShapeElement, by = 0) => [
  { x: e.x - by, y: e.y - by },
  { x: e.x + e.width + by, y: e.y - by },
  { x: e.x + e.width + by, y: e.y + e.height + by },
  { x: e.x - by, y: e.y + e.height + by },
];

/** A node and every node under it. */
const under = (els: ShapeElement[], id: string): ShapeElement[] => [
  byId(els, id),
  ...els.filter((e) => e.mindParentId === id).flatMap((c) => under(els, c.id)),
];

/** The outline round a branch and all that is under it, each box grown by `by`. */
const outlineOf = (els: ShapeElement[], id: string, by = 0) =>
  hullOf(under(els, id).flatMap((e) => cornersOf(e, by)));

/** Every line from the root, as it is drawn, that passes through another branch's outline. */
function rootLinesThroughFlowers(els: ShapeElement[]) {
  const root = byId(els, 'r');
  const hubs = els.filter((e) => e.mindParentId === 'r');
  const through: string[] = [];
  for (const hub of hubs) {
    const [ra, ha] = mindConnectorAnchors(mindSideOf(els, hub) ?? 'bubble', root, hub);
    const a = anchorPosition(root, ra);
    const b = anchorPosition(hub, ha);
    for (const other of hubs) {
      if (other.id !== hub.id && crossesHull(a, b, outlineOf(els, other.id), { x: 0, y: 0 }))
        through.push(`${hub.id} through ${other.id}`);
    }
  }
  return through;
}

/** How far each branch stands from the root, in reading order. */
const hubDistances = (els: ShapeElement[], count: number) =>
  Array.from({ length: count }, (_, b) => distance(byId(els, `b${b}`), byId(els, 'r')));

/** The branches that stand further out than both their neighbours: the back rank. */
const backRank = (far: number[]) =>
  far.flatMap((d, i) =>
    d > far[(i + far.length - 1) % far.length]! && d > far[(i + 1) % far.length]! ? [i] : [],
  );

/** The share of the circle round the root's centre that holds every box, that the boxes fill. */
function density(els: ShapeElement[]) {
  const c = centreOf(byId(els, 'r'));
  const radius = Math.max(
    ...els.flatMap((e) =>
      [
        [e.x, e.y],
        [e.x + e.width, e.y],
        [e.x, e.y + e.height],
        [e.x + e.width, e.y + e.height],
      ].map(([x, y]) => Math.hypot(x! - c.x, y! - c.y)),
    ),
  );
  return els.reduce((s, e) => s + e.width * e.height, 0) / (Math.PI * radius * radius);
}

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

  it('keeps every rule: nothing overlaps, no line behind a box or through a flower, a fixed point', () => {
    withOpenFans(() => {
      const els = lay(bigMap(13, 7, 5));
      expect(overlaps(els)).toBe(0);
      expect(connectorsBehindBoxes(els)).toEqual([]);
      expect(rootLinesThroughFlowers(els)).toEqual([]);
      const again = layoutMindTree(els, 'r', 'round');
      for (const e of els) expect(again.get(e.id)).toEqual({ x: e.x, y: e.y });
      const drawn = mindNodesInOrder(bigMap(13, 7, 5), 'r', 'round').map((n) => n.node.id);
      expect(mindNodesInOrder(els, 'r', 'round').map((n) => n.node.id)).toEqual(drawn);
    });
  });

  it('turns a front branch’s children from the branch behind it, and a back branch’s from the root', () => {
    withOpenFans(() => {
      const els = lay(bigMap(13, 7, 5));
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
          if (backs.includes(b))
            expect(off(towards, outward + Math.PI)).toBeGreaterThan(open - play);
          else if (beside) expect(off(towards, outward)).toBeGreaterThan(open - play);
        }
      }
    });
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
