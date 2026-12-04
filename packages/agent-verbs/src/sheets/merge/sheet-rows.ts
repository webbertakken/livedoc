// A sheet's rows merged three ways (docs/specs/027-repositories/native-files.md "A spreadsheet", both moved: "Rows",
// "A stretch of rows both changed", "The base"): rows merge as a text document's paragraphs do, by their readings. A
// stretch whose base, file and LiveDoc rows are as many merges cell by cell, row by row; a stretch only the file
// changed takes the file's rows added and removed; one both changed otherwise keeps LiveDoc's, the file's lost and
// noted. Without a base, rows pair by place and the file's rows past LiveDoc's are the item `rows`.
import { mergeSequences, type MergeChunk } from '@livedoc/text-documents';
import type { SheetSide } from './sheet-sides';

/** Rows merged cell by cell: the base's (none when baseless), LiveDoc's and the file's, by index. */
export type RowPair = { base: number | null; live: number; file: number };

/** A lost stretch: LiveDoc's row its note goes on, and the file's rows it lost (none: the file removed them). */
export type LostRows = { live: number; file: { from: number; to: number } | null };

export type RowsMerged = {
  pairs: RowPair[];
  // The file's rows to add, each run after LiveDoc's row at `after` (-1: at the top).
  inserts: { after: number; file: number[] }[];
  deletes: number[];
  lost: LostRows[];
  // Baseless: the file holds rows past LiveDoc's last.
  rowsPast: boolean;
};

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

export function mergeRows(base: SheetSide | null, live: SheetSide, file: SheetSide): RowsMerged {
  const merged: RowsMerged = { pairs: [], inserts: [], deletes: [], lost: [], rowsPast: false };
  if (!base) {
    merged.pairs = range(0, live.rows).map((i) => ({ base: null, live: i, file: i }));
    merged.rowsPast = file.rows > live.rows;
    return merged;
  }
  const chunks = mergeSequences(base.readings, live.readings, file.readings, (a, b) => a === b);
  for (const chunk of chunks) mergeChunk(chunk, merged);
  return merged;
}

function mergeChunk({ kind, base, ours, theirs }: MergeChunk, merged: RowsMerged): void {
  const bl = base.to - base.from;
  const ol = ours.to - ours.from;
  const tl = theirs.to - theirs.from;
  const pair = (n: number) =>
    range(0, n).forEach((i) =>
      merged.pairs.push({ base: base.from + i, live: ours.from + i, file: theirs.from + i }),
    );
  if (bl === ol && ol === tl) return pair(bl);
  if (kind === 'theirs') {
    // LiveDoc holds the base's rows here: the file's replace them, place by place, then added or removed.
    const kept = Math.min(bl, tl);
    pair(kept);
    if (tl > kept)
      merged.inserts.push({
        after: ours.from + kept - 1,
        file: range(theirs.from + kept, theirs.to),
      });
    merged.deletes.push(...range(ours.from + kept, ours.to));
    return;
  }
  // LiveDoc's change, or the same on both, stands.
  if (kind !== 'conflict') return;
  merged.lost.push({ live: ours.from, file: tl ? { from: theirs.from, to: theirs.to } : null });
}
