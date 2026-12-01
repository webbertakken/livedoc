// A printed page's gridlines (docs/specs/029-sheets/files-and-print.md "Print"): a block's inner and outer edges as
// segments, none crossing a merged cell. Pure.
import type { SheetRenderModel } from '@livedoc/sheets';

type Cell = SheetRenderModel['cells'][number];

/** The gridlines of a block, as segments in sheet px, none crossing a merged cell. */
export function gridLines(
  cells: readonly Pick<Cell, 'r' | 'c' | 'rowSpan' | 'colSpan'>[],
  xs: readonly number[],
  ys: readonly number[],
): [number, number, number, number][] {
  const rows = ys.length - 1;
  const cols = xs.length - 1;
  // The inner edges a merge covers: a vertical edge left of column c in row r, a horizontal one above row r.
  const noV = new Set<string>();
  const noH = new Set<string>();
  for (const cell of cells) {
    const r2 = Math.min(cell.r + (cell.rowSpan ?? 1), rows);
    const c2 = Math.min(cell.c + (cell.colSpan ?? 1), cols);
    for (let r = cell.r; r < r2; r++) for (let c = cell.c + 1; c < c2; c++) noV.add(`${r},${c}`);
    for (let r = cell.r + 1; r < r2; r++) for (let c = cell.c; c < c2; c++) noH.add(`${r},${c}`);
  }
  const out: [number, number, number, number][] = [];
  for (let c = 0; c <= cols; c++) {
    let from: number | null = null;
    for (let r = 0; r <= rows; r++) {
      const drawn = r < rows && !noV.has(`${r},${c}`);
      if (drawn && from === null) from = r;
      if (!drawn && from !== null) {
        out.push([xs[c]!, ys[from]!, xs[c]!, ys[r]!]);
        from = null;
      }
    }
  }
  for (let r = 0; r <= rows; r++) {
    let from: number | null = null;
    for (let c = 0; c <= cols; c++) {
      const drawn = c < cols && !noH.has(`${r},${c}`);
      if (drawn && from === null) from = c;
      if (!drawn && from !== null) {
        out.push([xs[from]!, ys[r]!, xs[c]!, ys[r]!]);
        from = null;
      }
    }
  }
  return out;
}
