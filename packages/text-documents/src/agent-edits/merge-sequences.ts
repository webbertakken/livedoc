// A three-way merge of sequences (docs/specs/027-repositories/native-files.md "A text document", both moved): each
// side's changes to the base as hunks, those of the two sides that overlap grouped as one stretch, each stretch named by
// who changed it. Changes that only meet at an edge (a paragraph added before one the other side edited) are two
// stretches, never a conflict; two sides adding at the same place are one. Pure and generic: the merge runs it on
// paragraphs and on a paragraph's characters.
import { diffSequences, editsWithin } from '../compare/compare-diff';

/** A stretch: `[from, to)` in each of the base, ours and theirs. */
export type MergeRange = { readonly from: number; readonly to: number };

/**
 * A stretch of the merge: `stable` where none changed it, `ours` or `theirs` where only that side did, `both` where
 * both made the same change, `conflict` where they made different ones.
 */
export type MergeChunk = {
  readonly kind: 'stable' | 'ours' | 'theirs' | 'both' | 'conflict';
  readonly base: MergeRange;
  readonly ours: MergeRange;
  readonly theirs: MergeRange;
};

/** One side's change: the base's `[from, to)` read as the side's `[sideFrom, sideTo)`. */
type Hunk = {
  readonly side: 'ours' | 'theirs';
  readonly from: number;
  readonly to: number;
  readonly sideFrom: number;
  readonly sideTo: number;
};

function hunksOf<T>(
  side: Hunk['side'],
  base: readonly T[],
  other: readonly T[],
  same: (x: T, y: T) => boolean,
): Hunk[] {
  const hunks: Hunk[] = [];
  let open: { from: number; to: number; sideFrom: number; sideTo: number } | null = null;
  let a = 0;
  let b = 0;
  const ops = diffSequences(base, other, same, editsWithin(Math.max(base.length, other.length)));
  for (const op of ops) {
    if (op.kind === 'same') {
      if (open) hunks.push({ side, ...open });
      open = null;
      a = op.a + 1;
      b = op.b + 1;
      continue;
    }
    open ??= { from: a, to: a, sideFrom: b, sideTo: b };
    if (op.kind === 'delete') open.to = a = op.a + 1;
    else open.sideTo = b = op.b + 1;
  }
  if (open) hunks.push({ side, ...open });
  return hunks;
}

/** Whether two hunks touch the same elements, or add at the same place. */
const overlaps = (x: { from: number; to: number }, y: Hunk): boolean =>
  (x.from < y.to && y.from < x.to) || (x.from === x.to && y.from === y.to && x.from === y.from);

/**
 * A group's stretch in one side: from its own hunks of that side, widened by the base it spans unchanged; else,
 * where the side changed nothing there, as many elements on from where the side stands.
 */
function sideRange(
  group: { from: number; to: number; hunks: readonly Hunk[] },
  side: Hunk['side'],
  at: { base: number; side: number },
): MergeRange {
  const own = group.hunks.filter((h) => h.side === side);
  const first = own[0];
  const last = own.at(-1);
  if (!first || !last) {
    const from = at.side + (group.from - at.base);
    return { from, to: from + (group.to - group.from) };
  }
  return {
    from: first.sideFrom - (first.from - group.from),
    to: last.sideTo + (group.to - last.to),
  };
}

function equalRanges<T>(
  a: readonly T[],
  ra: MergeRange,
  b: readonly T[],
  rb: MergeRange,
  same: (x: T, y: T) => boolean,
): boolean {
  if (ra.to - ra.from !== rb.to - rb.from) return false;
  for (let i = 0; i < ra.to - ra.from; i++)
    if (!same(a[ra.from + i]!, b[rb.from + i]!)) return false;
  return true;
}

/** The merge's stretches in order, covering every element of each sequence once. */
export function mergeSequences<T>(
  base: readonly T[],
  ours: readonly T[],
  theirs: readonly T[],
  same: (x: T, y: T) => boolean,
): MergeChunk[] {
  const oursHunks = hunksOf('ours', base, ours, same);
  const theirsHunks = hunksOf('theirs', base, theirs, same);
  const hunks = [...oursHunks, ...theirsHunks].sort((x, y) => x.from - y.from || x.to - y.to);
  // Hunks grouped while each overlaps the group so far.
  const groups: { from: number; to: number; hunks: Hunk[] }[] = [];
  for (const h of hunks) {
    const last = groups.at(-1);
    if (last?.hunks.some((g) => g.side !== h.side && overlaps(g, h))) {
      last.from = Math.min(last.from, h.from);
      last.to = Math.max(last.to, h.to);
      last.hunks.push(h);
    } else groups.push({ from: h.from, to: h.to, hunks: [h] });
  }
  const chunks: MergeChunk[] = [];
  let b = 0;
  let o = 0;
  let t = 0;
  for (const group of groups) {
    const range = {
      base: { from: group.from, to: group.to },
      ours: sideRange(group, 'ours', { base: b, side: o }),
      theirs: sideRange(group, 'theirs', { base: b, side: t }),
    };
    if (group.from > b)
      chunks.push({
        kind: 'stable',
        base: { from: b, to: group.from },
        ours: { from: o, to: range.ours.from },
        theirs: { from: t, to: range.theirs.from },
      });
    const sides = new Set(group.hunks.map((h) => h.side));
    const kind =
      sides.size === 1
        ? sides.has('ours')
          ? 'ours'
          : 'theirs'
        : equalRanges(ours, range.ours, theirs, range.theirs, same)
          ? 'both'
          : 'conflict';
    chunks.push({ kind, ...range });
    b = range.base.to;
    o = range.ours.to;
    t = range.theirs.to;
  }
  if (b < base.length || o < ours.length || t < theirs.length)
    chunks.push({
      kind: 'stable',
      base: { from: b, to: base.length },
      ours: { from: o, to: ours.length },
      theirs: { from: t, to: theirs.length },
    });
  return chunks;
}
