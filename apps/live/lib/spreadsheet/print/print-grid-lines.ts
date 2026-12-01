// A printed page's gridlines and borders (docs/specs/029-sheets/files-and-print.md "Print"): a block's inner and outer
// edges as segments, none crossing a merged cell; a cell's borders as lines, a double one two thin ones. Pure.
import type { SheetRenderModel } from '@livedoc/sheets';
import type { LaidOutLine } from '@livedoc/pdf-documents/laid-out';
import type { PageMapping } from './print-cell-marks';

type Cell = SheetRenderModel['cells'][number];
type Border = NonNullable<NonNullable<Cell['borders']>['t']>;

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

/** A cell's borders round its box (sheet px) as lines on the page: dashed and dotted kept, a double two 1 px lines. */
export function borderItems(
  borders: Cell['borders'],
  b: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  { X, Y, pt }: PageMapping,
): LaidOutLine[] {
  const out: LaidOutLine[] = [];
  const border = (x1: number, y1: number, x2: number, y2: number, line: Border | undefined) => {
    if (!line) return;
    if (line.s === 'double') {
      const [dx, dy] = y1 === y2 ? [0, 1] : [1, 0];
      for (const side of [-1, 1])
        out.push({
          kind: 'line',
          x1: X(x1 + dx * side),
          y1: Y(y1 + dy * side),
          x2: X(x2 + dx * side),
          y2: Y(y2 + dy * side),
          width: pt(1),
          colour: line.c,
        });
      return;
    }
    out.push({
      kind: 'line',
      x1: X(x1),
      y1: Y(y1),
      x2: X(x2),
      y2: Y(y2),
      width: pt(line.w),
      colour: line.c,
      ...(line.s === 'dashed' || line.s === 'dotted' ? { dash: line.s } : {}),
    });
  };
  border(b.x, b.y, b.x + b.w, b.y, borders?.t);
  border(b.x, b.y + b.h, b.x + b.w, b.y + b.h, borders?.b);
  border(b.x, b.y, b.x, b.y + b.h, borders?.l);
  border(b.x + b.w, b.y, b.x + b.w, b.y + b.h, borders?.r);
  return out;
}
