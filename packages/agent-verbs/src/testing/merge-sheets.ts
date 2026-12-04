// Sheets for the merge suites, typed as a person types them: each sheet a grid of inputs, its rows and columns ids
// tagged by side so a test reads which side a write lands on. Test-only.
import {
  AGENT_LOCALE,
  readTypedInput,
  SheetLimits,
  sheetFromJson,
  sheetsCtxOf,
  type CellFormat,
  type SheetCellJson,
  type SheetLayout,
} from '@livedoc/sheets';
import type { LiveSheet } from '../sheets/merge/spreadsheet-merge-plan';

/** A grid's cells: a string is typed; an object adds a format or a note. */
export type GridCell = string | { t?: string; f?: CellFormat; n?: string };

const ROWS = 12;
const COLS = 6;

/** A side's sheets, `{ title: grid }` in order, ids tagged `tag`; LiveDoc's at revision 7. */
export function sheetsOf(
  tag: string,
  grids: Record<string, GridCell[][]>,
  layouts: Record<string, Partial<SheetLayout>> = {},
): LiveSheet[] {
  const sheets = Object.entries(grids).map(([title, grid], s) => ({
    id: `${tag}${s}`,
    title,
    rev: 7,
    layout: {
      rows: Array.from({ length: ROWS }, (_, i) => `${tag}${s}r${i}`),
      cols: Array.from({ length: COLS }, (_, i) => `${tag}${s}c${i}`),
      ...layouts[title],
    },
    cells: [] as SheetCellJson[],
    grid,
  }));
  const full = new Map(
    sheets.map((s, i) => [
      s.id,
      sheetFromJson({
        ...s,
        tabId: s.id,
        createdAt: i,
        updatedAt: 0,
        updatedBy: { id: '', name: '', color: '' },
      }),
    ]),
  );
  return sheets.map(({ grid, ...sheet }) => {
    const ctx = sheetsCtxOf(full, sheet.id, SheetLimits.spreadsheet.input);
    grid.forEach((row, r) =>
      row.forEach((cell, c) => {
        const { t, f, n } = typeof cell === 'string' ? { t: cell } : cell;
        const read = t ? readTypedInput(t, AGENT_LOCALE, ctx) : null;
        if (read && read.kind !== 'value') throw new Error(`cannot type ${t}`);
        if (!read && !f && n === undefined) return;
        sheet.cells.push({
          r: sheet.layout.rows[r]!,
          c: sheet.layout.cols[c]!,
          ...(read ? { i: read.input } : {}),
          ...(f ? { f } : {}),
          ...(n === undefined ? {} : { n }),
        });
      }),
    );
    return sheet;
  });
}

/** Row ids made by a merge, in order. */
export function rowIds(): () => string {
  let n = 0;
  return () => `new${n++}`;
}
