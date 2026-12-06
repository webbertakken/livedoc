// What the Round layout's tests share (mind-layout-fan.test.ts, mind-layout-fan-ranks.test.ts): maps to lay out,
// and the measures the rules of docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle" are read
// from. Test support only.

import { createShape } from './factories';
import { anchorPosition } from './geometry';
import { crossesHull, hullOf } from './mind-fan-body';
import { mindConnectorAnchors } from './mind-flow';
import { mindSideOf } from './mind-direction';
import { layoutMindTree } from './mind-layout';
import type { Element, ShapeElement } from './index';

export const node = (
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

export const ROOT = { w: 230, h: 230 };
export const BRANCH = { w: 230, h: 64 };
export const TWIG = { w: 220, h: 44 };
export const LEAF = { w: 250, h: 38 };

/** A map like the Survival one: `branches` branches, each with about `twigs` children of about `leaves` leaves, the
 *  counts varying by position so the branches differ in size. */
export function bigMap(branches: number, twigs: number, leaves: number): Element[] {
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

export const lay = (els: Element[]): ShapeElement[] => {
  // A map drawn nowhere yet (every node at the origin) is laid out afresh, as a new map is.
  const at = layoutMindTree(els, 'r', 'round', undefined, 'round', undefined, true);
  return els.map((e) => ({ ...e, ...at.get(e.id) }) as ShapeElement);
};

export const byId = (els: ShapeElement[], id: string) => els.find((e) => e.id === id)!;
export const centreOf = (n: ShapeElement) => ({ x: n.x + n.width / 2, y: n.y + n.height / 2 });
export const distance = (a: ShapeElement, b: ShapeElement) =>
  Math.hypot(centreOf(a).x - centreOf(b).x, centreOf(a).y - centreOf(b).y);

export function bounds(els: ShapeElement[]) {
  const x0 = Math.min(...els.map((e) => e.x));
  const x1 = Math.max(...els.map((e) => e.x + e.width));
  const y0 = Math.min(...els.map((e) => e.y));
  const y1 = Math.max(...els.map((e) => e.y + e.height));
  return { width: x1 - x0, height: y1 - y0 };
}

export const overlaps = (els: ShapeElement[]) => {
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

export function segmentHits(
  a: { x: number; y: number },
  b: { x: number; y: number },
  r: ShapeElement,
) {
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
export function connectorsBehindBoxes(els: ShapeElement[]) {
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

export const cornersOf = (e: ShapeElement, by = 0) => [
  { x: e.x - by, y: e.y - by },
  { x: e.x + e.width + by, y: e.y - by },
  { x: e.x + e.width + by, y: e.y + e.height + by },
  { x: e.x - by, y: e.y + e.height + by },
];

/** A node and every node under it. */
export const under = (els: ShapeElement[], id: string): ShapeElement[] => [
  byId(els, id),
  ...els.filter((e) => e.mindParentId === id).flatMap((c) => under(els, c.id)),
];

/** The outline round a branch and all that is under it, each box grown by `by`. */
export const outlineOf = (els: ShapeElement[], id: string, by = 0) =>
  hullOf(under(els, id).flatMap((e) => cornersOf(e, by)));

/** Every line from the root, as it is drawn, that passes through another branch's outline. */
export function rootLinesThroughFlowers(els: ShapeElement[]) {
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
export const hubDistances = (els: ShapeElement[], count: number) =>
  Array.from({ length: count }, (_, b) => distance(byId(els, `b${b}`), byId(els, 'r')));

/** The branches that stand further out than both their neighbours: the back rank. */
export const backRank = (far: number[]) =>
  far.flatMap((d, i) =>
    d > far[(i + far.length - 1) % far.length]! && d > far[(i + 1) % far.length]! ? [i] : [],
  );

/** The share of the circle round the root's centre that holds every box, that the boxes fill. */
export function density(els: ShapeElement[]) {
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
