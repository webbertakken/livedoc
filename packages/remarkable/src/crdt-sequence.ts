// A CRDT sequence's order (docs/specs/020-import-export/remarkable-import.md "The page format"): each item names the
// item to its left and right, and the page's order is the topological order those links give, as rmscene's
// `toposort_items` finds it (MIT, Rick Lupton): Kahn's algorithm, concurrent inserts the higher author first, then the
// lower counter. A link to an item not in the sequence, or to the end marker, is the sequence's start or end.
import { idKey, RmFormatError, type CrdtId } from './data-stream';

export type CrdtItem<T> = {
  readonly id: CrdtId;
  readonly left: CrdtId;
  readonly right: CrdtId;
  readonly deletedLength: number;
  readonly value: T;
};

const isEndMarker = (id: CrdtId): boolean => id.part1 === 0 && id.part2 === 0;

const START = '<start>';
const END = '<end>';

// Lower sorts first: the start, then items (higher author first, then lower counter), then the end.
function before(a: string, b: string, ids: ReadonlyMap<string, CrdtId>): boolean {
  const rank = (k: string) => (k === START ? 0 : k === END ? 2 : 1);
  if (rank(a) !== rank(b)) return rank(a) < rank(b);
  const x = ids.get(a)!;
  const y = ids.get(b)!;
  return x.part1 !== y.part1 ? x.part1 > y.part1 : x.part2 < y.part2;
}

class ReadyHeap {
  private readonly heap: string[] = [];
  private readonly ids: ReadonlyMap<string, CrdtId>;

  constructor(ids: ReadonlyMap<string, CrdtId>) {
    this.ids = ids;
  }

  get size(): number {
    return this.heap.length;
  }

  push(key: string): void {
    const h = this.heap;
    h.push(key);
    let i = h.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!before(h[i]!, h[parent]!, this.ids)) break;
      [h[i], h[parent]] = [h[parent]!, h[i]!];
      i = parent;
    }
  }

  pop(): string {
    const h = this.heap;
    const top = h[0]!;
    const last = h.pop()!;
    if (h.length > 0) {
      h[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let least = i;
        if (l < h.length && before(h[l]!, h[least]!, this.ids)) least = l;
        if (r < h.length && before(h[r]!, h[least]!, this.ids)) least = r;
        if (least === i) break;
        [h[i], h[least]] = [h[least]!, h[i]!];
        i = least;
      }
    }
    return top;
  }
}

/** The items in the sequence's order. Throws `RmFormatError` on a cycle. */
export function orderCrdtItems<T>(items: readonly CrdtItem<T>[]): CrdtItem<T>[] {
  const byKey = new Map<string, CrdtItem<T>>();
  for (const item of items) byKey.set(idKey(item.id), item);
  const ids = new Map<string, CrdtId>([...byKey].map(([k, item]) => [k, item.id]));
  const side = (id: CrdtId, fallback: string) => {
    const k = idKey(id);
    return isEndMarker(id) || !byKey.has(k) ? fallback : k;
  };
  const inDegree = new Map<string, number>([
    [START, 0],
    [END, 0],
  ]);
  const dependents = new Map<string, string[]>();
  const link = (from: string, to: string) => {
    inDegree.set(to, (inDegree.get(to) ?? 0) + 1);
    const list = dependents.get(from);
    if (list) list.push(to);
    else dependents.set(from, [to]);
  };
  for (const [k, item] of byKey) {
    if (!inDegree.has(k)) inDegree.set(k, 0);
    link(side(item.left, START), k);
    link(k, side(item.right, END));
  }
  const ready = new ReadyHeap(ids);
  for (const [k, degree] of inDegree) if (degree === 0) ready.push(k);
  const ordered: CrdtItem<T>[] = [];
  while (ready.size > 0) {
    const k = ready.pop();
    if (k === END) break;
    const item = byKey.get(k);
    if (item) ordered.push(item);
    for (const next of dependents.get(k) ?? []) {
      const left = inDegree.get(next)! - 1;
      inDegree.set(next, left);
      if (left === 0) ready.push(next);
    }
  }
  if (ordered.length !== byKey.size) throw new RmFormatError('a CRDT sequence has a cycle');
  return ordered;
}
