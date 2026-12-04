// How a spreadsheet merge reads each side (docs/specs/027-repositories/native-files.md "A spreadsheet", both moved:
// "How a sheet is read"): a sheet's rows run to its last row holding a cell, each read as its cells' inputs as typed
// (a formula in its own sheet's places), its columns to its last column holding a cell; a cell's format compares
// whole. The base, the file and LiveDoc are each read so, every one in its own sheets.
import {
  AGENT_LOCALE,
  canonicalJson,
  cellKey,
  inputAsText,
  SheetLimits,
  sheetFromJson,
  sheetsCtxOf,
  type CellFormat,
  type CellInput,
  type SheetJson,
  type SheetsCtx,
} from '@livedoc/sheets';

/** A sheet as the merge reads it: a file's as File › Open reads it, LiveDoc's as the api answers it. */
export type MergeSheet = Pick<SheetJson, 'id' | 'title' | 'layout' | 'cells'> & {
  // The file's comment threads on it (a file's only).
  threads?: readonly unknown[];
};

/** A cell as the merge compares it: its input as typed and its format, each whole. */
export type CellView = {
  input?: CellInput;
  text: string;
  format?: CellFormat;
  formatKey: string;
  note?: string;
};

/** A sheet read: its used rows and columns, each row's reading, and its cells by place. */
export type SheetSide = {
  sheet: MergeSheet;
  ctx: SheetsCtx;
  rows: number;
  cols: number;
  readings: string[];
  cellAt(r: number, c: number): CellView | undefined;
};

const PERSON = { id: '', name: '', color: '' };

const holds = (cell: SheetJson['cells'][number]) =>
  cell.i !== undefined || cell.f !== undefined || cell.n !== undefined;

/** Every sheet of one side, read in its own workbook (its formulas name its own sheets). */
export function readSides(sheets: readonly MergeSheet[]): SheetSide[] {
  const full = new Map(
    sheets.map((s, i) => [
      s.id,
      sheetFromJson({
        ...s,
        tabId: s.id,
        rev: 0,
        createdAt: i,
        updatedAt: 0,
        updatedBy: PERSON,
      }),
    ]),
  );
  return sheets.map((sheet) =>
    readSide(sheet, sheetsCtxOf(full, sheet.id, SheetLimits.spreadsheet.input)),
  );
}

function readSide(sheet: MergeSheet, ctx: SheetsCtx): SheetSide {
  const rowAt = new Map(sheet.layout.rows.map((id, i) => [id, i]));
  const colAt = new Map(sheet.layout.cols.map((id, i) => [id, i]));
  const byKey = new Map<string, CellView>();
  let rows = 0;
  let cols = 0;
  for (const cell of sheet.cells) {
    const r = rowAt.get(cell.r);
    const c = colAt.get(cell.c);
    if (r === undefined || c === undefined || !holds(cell)) continue;
    rows = Math.max(rows, r + 1);
    cols = Math.max(cols, c + 1);
    byKey.set(cellKey(cell.r, cell.c), {
      ...(cell.i === undefined ? {} : { input: cell.i }),
      text: inputAsText(cell.i, ctx, AGENT_LOCALE),
      ...(cell.f === undefined ? {} : { format: cell.f }),
      formatKey: cell.f === undefined ? '' : canonicalJson(cell.f),
      ...(cell.n === undefined ? {} : { note: cell.n }),
    });
  }
  const cellAt = (r: number, c: number) => {
    const row = sheet.layout.rows[r];
    const col = sheet.layout.cols[c];
    return row === undefined || col === undefined ? undefined : byKey.get(cellKey(row, col));
  };
  const readings = Array.from({ length: rows }, (_, r) => rowReading(cellAt, r, cols));
  return { sheet, ctx, rows, cols, readings, cellAt };
}

// A row's inputs across as typed, its empty cells at the end left out so sides of other widths read alike.
function rowReading(
  cellAt: (r: number, c: number) => CellView | undefined,
  r: number,
  cols: number,
): string {
  const texts = Array.from({ length: cols }, (_, c) => cellAt(r, c)?.text ?? '');
  while (texts.length && texts.at(-1) === '') texts.pop();
  return JSON.stringify(texts);
}
