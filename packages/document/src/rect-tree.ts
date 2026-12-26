// The rect tree (docs/specs/008-canvas/canvas-performance.md "A drawing grows in step with its tab"): which of many
// boxes a rect or a line meets, asked at the cost of what it meets however the boxes lie, heaped on one spot or
// strewn far apart. Everything a drawing asks per arrow or per label about the rest of the tab goes through one.
//
// Balanced trees of bounding boxes, split at the median along the longer side. Adding one item merges the trees no
// larger than itself, so there are never more than a handful of trees and an item is rebuilt a few times only.
// Answers come back once each, in the order the items went in.

import { pointInRect, type Point, type Rect } from './geometry-primitives';
import { stretchReaches, type Stretch } from './path-stretches';

const LEAF_ITEMS = 8;

type Item<T> = { value: T; rect: Rect; order: number };
// `first` and `last`: the orders of the items in it.
type Node<T> = { box: Rect; count: number; first: number; last: number } & (
  { items: readonly Item<T>[] } | { halves: readonly [Node<T>, Node<T>] }
);

export type RectTree<T> = {
  /** Adds an item; one whose rect is not a usable box is left out, for nothing can meet it. */
  add: (value: T, rect: Rect) => void;
  /** Whether any item overlaps `rect` (edges that only touch do not). */
  meetsAny: (rect: Rect) => boolean;
  /** The items that overlap `rect`. */
  meeting: (rect: Rect) => T[];
  /** The earliest item, from the `from`th on, whose rect holds the point (its edges included). */
  firstHolding: (point: Point, from: number) => T | null;
  /** The items any of the stretches comes within its reach of. */
  along: (stretches: readonly Stretch[]) => T[];
};

const usable = (r: Rect) =>
  Number.isFinite(r.x) &&
  Number.isFinite(r.y) &&
  Number.isFinite(r.width) &&
  Number.isFinite(r.height) &&
  r.width >= 0 &&
  r.height >= 0;

const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

function boxAround(items: readonly Item<unknown>[]): Rect {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { rect: r } of items) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.width);
    y1 = Math.max(y1, r.y + r.height);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

function plant<T>(items: Item<T>[]): Node<T> {
  const box = boxAround(items);
  const count = items.length;
  const about = {
    box,
    count,
    first: items.reduce((least, i) => Math.min(least, i.order), Infinity),
    last: items.reduce((most, i) => Math.max(most, i.order), 0),
  };
  if (count <= LEAF_ITEMS) return { ...about, items };
  const middle =
    box.width >= box.height
      ? (i: Item<T>) => i.rect.x + i.rect.width / 2
      : (i: Item<T>) => i.rect.y + i.rect.height / 2;
  const sorted = [...items].sort((a, b) => middle(a) - middle(b));
  const half = count >> 1;
  return { ...about, halves: [plant(sorted.slice(0, half)), plant(sorted.slice(half))] };
}

function* itemsOf<T>(node: Node<T>): Generator<Item<T>> {
  if ('items' in node) yield* node.items;
  else for (const half of node.halves) yield* itemsOf(half);
}

// Walks the items whose box, and every box around it, passes `test`; stops when `visit` answers true.
function walk<T>(
  node: Node<T>,
  test: (box: Rect) => boolean,
  visit: (item: Item<T>) => boolean,
): boolean {
  if (!test(node.box)) return false;
  if ('halves' in node)
    return walk(node.halves[0], test, visit) || walk(node.halves[1], test, visit);
  for (const item of node.items) if (test(item.rect) && visit(item)) return true;
  return false;
}

function earliestHolding<T>(
  node: Node<T>,
  point: Point,
  from: number,
  best: Item<T> | null,
): Item<T> | null {
  if (node.last < from || (best && node.first >= best.order) || !pointInRect(node.box, point))
    return best;
  if ('halves' in node) {
    // The half that may hold the earlier one first, so the other is often passed over.
    const [a, b] =
      node.halves[0].first <= node.halves[1].first ? node.halves : [node.halves[1], node.halves[0]];
    return earliestHolding(b, point, from, earliestHolding(a, point, from, best));
  }
  let found = best;
  for (const item of node.items)
    if (item.order >= from && (!found || item.order < found.order) && pointInRect(item.rect, point))
      found = item;
  return found;
}

export function createRectTree<T>(from: Iterable<readonly [T, Rect]> = []): RectTree<T> {
  let order = 0;
  const first: Item<T>[] = [];
  for (const [value, rect] of from) if (usable(rect)) first.push({ value, rect, order: order++ });
  // Largest first; each at least twice the next once items are added one by one.
  const trees: Node<T>[] = first.length > 0 ? [plant(first)] : [];

  const collect = (tests: Iterable<(box: Rect) => boolean>): T[] => {
    const found = new Set<Item<T>>();
    const keep = (item: Item<T>) => {
      found.add(item);
      return false;
    };
    for (const test of tests) for (const tree of trees) walk(tree, test, keep);
    return [...found].sort((a, b) => a.order - b.order).map((i) => i.value);
  };

  return {
    add(value, rect) {
      if (!usable(rect)) return;
      const items: Item<T>[] = [{ value, rect, order: order++ }];
      while (trees.length > 0 && trees[trees.length - 1]!.count <= items.length)
        items.push(...itemsOf(trees.pop()!));
      trees.push(plant(items));
    },
    meetsAny: (rect) =>
      trees.some((tree) =>
        walk(
          tree,
          (box) => overlap(box, rect),
          () => true,
        ),
      ),
    meeting: (rect) => collect([(box) => overlap(box, rect)]),
    firstHolding(point, from) {
      let best: Item<T> | null = null;
      for (const tree of trees) best = earliestHolding(tree, point, from, best);
      return best && best.value;
    },
    along: (stretches) => collect(stretches.map((s) => (box: Rect) => stretchReaches(s, box))),
  };
}
