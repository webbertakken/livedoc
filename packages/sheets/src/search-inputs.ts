// A Sheet tab's part of its content search text (docs/specs/013-workspace/content-search.md
// "tabSearchText"): the inputs of its sheets' cells that are not formulas, each sheet row by row in layout order.

import type { CellInput } from './sheet';
import type { SheetJson } from './sheet-json';

function inputText(input: CellInput | undefined): string | null {
  if (!input) return null;
  if ('s' in input) return input.s === '' ? null : input.s;
  if ('n' in input) return String(input.n);
  if ('b' in input) return input.b ? 'TRUE' : 'FALSE';
  return null;
}

// Each sheet's cells sorted by their place in the layout, so the work follows the filled cells (a few thousand), never
// the grid (up to 20 million positions in a spreadsheet).
export function sheetSearchInputs(sheets: readonly SheetJson[]): string[] {
  return sheets.flatMap((sheet) => {
    const rowAt = new Map(sheet.layout.rows.map((id, i) => [id, i]));
    const colAt = new Map(sheet.layout.cols.map((id, i) => [id, i]));
    const placed: { row: number; col: number; text: string }[] = [];
    for (const cell of sheet.cells) {
      const row = rowAt.get(cell.r);
      const col = colAt.get(cell.c);
      const text = inputText(cell.i);
      if (row !== undefined && col !== undefined && text !== null) placed.push({ row, col, text });
    }
    return placed.sort((a, b) => a.row - b.row || a.col - b.col).map((p) => p.text);
  });
}
