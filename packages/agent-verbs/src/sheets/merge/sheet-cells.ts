// A row's cells merged three ways (docs/specs/027-repositories/native-files.md "A spreadsheet", both moved: "Cells",
// "A note on a cell", "A formula the file wrote"): by column, a cell's input and its format each whole. Only the
// file's change is written; the same change on both is taken once; one both changed differently keeps LiveDoc's, the
// file's noted on the cell. Without a base every difference is LiveDoc's kept and the file's noted.
import type { CellChange, CellInput, FormatPatch } from '@livedoc/sheets';
import type { CellView } from './sheet-sides';

/** A cell's three sides: the base's (undefined: empty), LiveDoc's and the file's; `baseless` when there is no base. */
export type CellSides = {
  base: CellView | undefined;
  live: CellView | undefined;
  file: CellView | undefined;
  baseless: boolean;
};

/** What the merge does to one cell: the input to write (undefined: none), the format patch, the words to note. */
export type CellMerged = {
  input?: CellInput | null;
  format?: FormatPatch | null;
  noted: string[];
};

/** Whose change a part is, by the text it compares by. */
function whose(base: string, live: string, file: string, baseless: boolean) {
  const fileChanged = baseless ? file !== live : file !== base;
  const liveChanged = baseless || live !== base;
  if (!fileChanged || file === live) return 'none';
  return liveChanged ? 'both' : 'file';
}

/** The patch that makes a cell's format the file's whole: its keys set, LiveDoc's others taken off. */
function wholeFormat(live: CellView | undefined, file: CellView | undefined): FormatPatch | null {
  if (!file?.format) return null;
  const patch: Record<string, unknown> = { ...file.format };
  for (const key of Object.keys(live?.format ?? {})) if (!(key in patch)) patch[key] = null;
  return patch;
}

export function mergeCell({ base, live, file, baseless }: CellSides): CellMerged {
  const merged: CellMerged = { noted: [] };
  const text = (cell: CellView | undefined) => cell?.text ?? '';
  const format = (cell: CellView | undefined) => cell?.formatKey ?? '';
  const input = whose(text(base), text(live), text(file), baseless);
  if (input === 'file') merged.input = file?.input ?? null;
  else if (input === 'both') merged.noted.push(file?.text ? file.text : 'removed');
  const look = whose(format(base), format(live), format(file), baseless);
  if (look === 'file') merged.format = wholeFormat(live, file);
  else if (look === 'both') merged.noted.push('formatting');
  return merged;
}

/** A note's words added to what the cell holds ('': none), after a blank line; as it was when it holds them. */
export function noteAdded(held: string, words: string): string {
  if (held.includes(words)) return held;
  return held ? `${held}\n\n${words}` : words;
}

/** A cell change at ids, leaving out what does not change. */
export function changeAt(
  r: string,
  c: string,
  parts: { i?: CellInput | null; f?: FormatPatch | null },
): CellChange | null {
  const change: CellChange = { r, c };
  if (parts.i !== undefined) change.i = parts.i;
  if (parts.f !== undefined) change.f = parts.f;
  return Object.keys(change).length > 2 ? change : null;
}
