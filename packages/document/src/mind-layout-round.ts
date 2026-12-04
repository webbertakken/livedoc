// The Round layout (docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle").
//
// The root's branches stand on a ring close round it, in the order drawn, clockwise from the seam. Everything under
// a branch is its COLUMN: laid out as a Tree when the branch stands east of the root's centre, Leftward when west.
// The columns stand round the root on one circle, each in a wedge of its own (mind-round-wedges.ts), and a branch
// sits on the ring on the line from the root to its column. A branch with no children is its own column.
//
// Pure geometry over the tree, like the other layouts here. Deterministic, and a fixed point: the order a layout
// reads back is the order it was laid out in (mind-order.ts), and every coordinate is rounded.

import { layoutBranch, stackMindBranch, type Branch, type StackContext } from './mind-layout-stack';
import {
  MIND_GROUP_PADDING,
  centre,
  isPlaced,
  kidsOf,
  type MindLayout,
  type MindPoint,
  type Tree,
} from './mind-layout-tree';
import type { MindGaps } from './mind-flow';
import { BUBBLE_SEAM } from './mind-order';
import { TAU, wedgesFor, type Column } from './mind-round-wedges';
import type { ElementId, ShapeElement } from './index';

/** How many times the ring may grow to keep its branches clear of each other before the layout settles for it. */
const RING_GROWTHS = 8;
const RING_GROWTH = 1.15;
/** How much of the ring the branches may fill, side by side at their widest: the rest is for where they stand apart. */
const RING_FILL = 0.7;
/** The room a branch leaves between itself and its column, as a share of the column's height: the branch stands out
 *  by its own children, wherever they stand, with room for its lines to fan out to them (default D712). */
const HUB_FAN = 0.3;

type Offsets = Map<ElementId, MindPoint>;

/** What a branch's column is: its size, and where every node under the branch stands in it, either way it grows. */
type Built = {
  node: ShapeElement;
  /** A branch with nothing under it is its own column. */
  lone: boolean;
  width: number;
  height: number;
  east: Offsets;
  west: Offsets;
};

// How far a box reaches from its centre, to a corner: a ring clears the box whichever way it faces.
const corner = (n: ShapeElement) => Math.hypot(n.width, n.height) / 2;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

// A node in a Round map grows by the side it stands on, never by a direction of its own, and a hand-placed node is
// laid out in its slot and put back where it was after: the column is laid out from nodes holding neither.
function plain(tree: Tree): Tree {
  const out: Tree = new Map();
  for (const [id, kids] of tree) {
    out.set(
      id,
      kids.map((k) => {
        const { mindPlaced: _placed, mindFlow: _flow, ...rest } = k;
        return rest;
      }),
    );
  }
  return out;
}

function columnSide(branch: Branch, node: ShapeElement, sizes: Map<ElementId, ShapeElement>) {
  const nodes = [...branch.pos].filter(([id]) => id !== node.id);
  const grouped = nodes.some(([id]) => sizes.get(id)!.mindGroup);
  const pad = grouped ? MIND_GROUP_PADDING : 0;
  const x0 = Math.min(...nodes.map(([, p]) => p.x)) - pad;
  const x1 = Math.max(...nodes.map(([id, p]) => p.x + sizes.get(id)!.width)) + pad;
  // A group's frame is wider than its members across the column, and the branch's own box counts it.
  const y0 = grouped ? branch.box.y0 : Math.min(...nodes.map(([, p]) => p.y));
  const y1 = grouped
    ? branch.box.y1
    : Math.max(...nodes.map(([id, p]) => p.y + sizes.get(id)!.height));
  return { nodes, x0, y0, x1, y1 };
}

function buildColumn(
  ctx: StackContext,
  node: ShapeElement,
  sizes: Map<ElementId, ShapeElement>,
): Built {
  if (kidsOf(ctx.tree, node.id).length === 0) {
    return {
      node,
      lone: true,
      width: node.width,
      height: node.height,
      east: new Map(),
      west: new Map(),
    };
  }
  const sides = (['tree', 'leftward'] as const).map((flow) =>
    columnSide(layoutBranch(ctx, node, flow), node, sizes),
  );
  const width = Math.max(...sides.map((s) => s.x1 - s.x0));
  const height = Math.max(...sides.map((s) => s.y1 - s.y0));
  // Measured from the column's top-left; a column that grows west keeps its inner (east) edge where it is.
  const offsets = (s: (typeof sides)[number], inset: number): Offsets =>
    new Map(s.nodes.map(([id, p]) => [id, { x: p.x - s.x0 + inset, y: p.y - s.y0 }]));
  return {
    node,
    lone: false,
    width,
    height,
    east: offsets(sides[0]!, 0),
    west: offsets(sides[1]!, width - (sides[1]!.x1 - sides[1]!.x0)),
  };
}

type Placed = {
  built: Built;
  x: number;
  y: number;
  east: boolean;
  mid: number;
  hubAt: number;
};

const overlap = (a: ShapeElement, b: ShapeElement, by: number) =>
  a.x < b.x + b.width + by &&
  b.x < a.x + a.width + by &&
  a.y < b.y + b.height + by &&
  b.y < a.y + a.height + by;

/** Where each branch with a column stands, as the centre of its box: in the middle of its wedge, part of the way out. */
function standOnRing(placed: Placed[], gaps: MindGaps): Map<ElementId, MindPoint> {
  return new Map(
    placed
      .filter((p) => !p.built.lone)
      .map((p) => {
        const half = p.built.node.width / 2;
        const ring = p.hubAt;
        // Wholly on its column's side of the root's centre, and clear of the column.
        const x = p.east
          ? clamp(ring * Math.cos(p.mid), half, p.x - half - gaps.sibling)
          : clamp(ring * Math.cos(p.mid), p.x + p.built.width + half + gaps.sibling, -half);
        const y = Math.sqrt(Math.max(ring * ring - x * x, 0)) * (Math.sin(p.mid) < 0 ? -1 : 1);
        return [p.built.node.id, { x, y }] as const;
      }),
  );
}

/** Lay the map out Round: fills `out` with every node under the root, the root itself staying where it is. */
export function roundLayout(
  tree: Tree,
  out: MindLayout,
  root: ShapeElement,
  gaps: MindGaps,
  ctx: Pick<StackContext, 'sideOf'>,
): void {
  const branches = kidsOf(tree, root.id);
  if (branches.length === 0) return;
  const loose = plain(tree);
  const sizes = new Map<ElementId, ShapeElement>();
  for (const kids of loose.values()) for (const k of kids) sizes.set(k.id, k);
  const stack: StackContext = { ...ctx, tree: loose, gaps };
  const columns = branches.map((b) => buildColumn(stack, sizes.get(b.id)!, sizes));
  const origin = centre(root);
  const reach = Math.hypot(root.width, root.height) / 2;
  const nodes = columns.filter((c) => !c.lone).map((c) => c.node);
  const biggest = Math.max(0, ...nodes.map(corner));
  // The branches' ring: wide enough for every one of them side by side round it, and grown while two are in the way.
  let ring = nodes.length
    ? Math.max(
        reach + gaps.child + biggest,
        // Every branch's room along the ring is its width and a gap, and they may not all sit where it is widest.
        nodes.reduce((s, n) => s + n.width + gaps.child, 0) / (TAU * RING_FILL),
      )
    : 0;
  const asColumns = columns.map((c): Column => ({
    width: c.width,
    height: c.height,
    ...(c.lone ? {} : { hub: { width: c.node.width, height: c.node.height } }),
  }));
  const wedgesOn = (ringAt: number) =>
    wedgesFor(asColumns, {
      nearest: (nodes.length ? ringAt + biggest : reach) + gaps.child,
      ring: ringAt,
      fan: HUB_FAN,
      gap: gaps.child,
      seam: BUBBLE_SEAM,
    });
  let placed: Placed[] = [];
  let stands = new Map<ElementId, MindPoint>();
  for (let attempt = 0; attempt <= RING_GROWTHS; attempt++) {
    const wedges = wedgesOn(ring);
    placed = columns.map((built, i) => ({ built, ...wedges.slots[i]! }));
    stands = standOnRing(placed, gaps);
    const boxes = nodes.map((n) => ({
      ...n,
      x: stands.get(n.id)!.x - n.width / 2,
      y: stands.get(n.id)!.y - n.height / 2,
    }));
    const crowded = boxes.some((a, i) =>
      boxes.slice(i + 1).some((b) => overlap(a, b, gaps.sibling)),
    );
    if (!crowded) break;
    ring *= RING_GROWTH;
  }
  const eastOf = new Map<ElementId, boolean>();
  for (const { built, x, y, east } of placed) {
    eastOf.set(built.node.id, east);
    if (built.lone) {
      out.set(built.node.id, { x: Math.round(origin.x + x), y: Math.round(origin.y + y) });
      continue;
    }
    const at = stands.get(built.node.id)!;
    out.set(built.node.id, {
      x: Math.round(origin.x + at.x - built.node.width / 2),
      y: Math.round(origin.y + at.y - built.node.height / 2),
    });
    for (const [id, p] of east ? built.east : built.west) {
      eastOf.set(id, east);
      out.set(id, { x: Math.round(origin.x + x + p.x), y: Math.round(origin.y + y + p.y) });
    }
  }
  keepPlaced(tree, out, root, gaps, ctx, eastOf);
}

// A node placed by hand keeps its own position, and the branch under it is laid out from there in the way its column
// grows. The layout has still left its slot for it. A branch of the root is the exception: its column stays in its
// slot, which is where the branch's own columns are meant to stand.
function keepPlaced(
  tree: Tree,
  out: MindLayout,
  root: ShapeElement,
  gaps: MindGaps,
  ctx: Pick<StackContext, 'sideOf'>,
  eastOf: ReadonlyMap<ElementId, boolean>,
): void {
  const settled = new Set<ElementId>();
  for (const kids of tree.values()) {
    for (const k of kids) {
      if (settled.has(k.id) || !isPlaced(k)) continue;
      out.set(k.id, { x: k.x, y: k.y });
      if (k.mindParentId === root.id) continue;
      stackMindBranch(
        { ...ctx, tree, gaps },
        out,
        k,
        eastOf.get(k.id) === false ? 'leftward' : 'tree',
      );
      const walk = (id: ElementId) => {
        for (const c of kidsOf(tree, id)) {
          settled.add(c.id);
          walk(c.id);
        }
      };
      walk(k.id);
    }
  }
}
