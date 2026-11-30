// A file imported into an open spreadsheet (docs/specs/029-sheets/files-and-print.md "Import", D591-D593): its sheets
// made ready to join the spreadsheet's (Insert New Sheet(s), Replace Spreadsheet), or its first sheet's cells pasted
// into the active sheet (Replace Current Sheet, Append to Current Sheet, Replace Data at Selected Cell). What each way
// leaves behind is named, for the import report.
import { pasteClip, type PasteResult } from '../commands-paste';
import type { SheetClip } from '../clipboard';
import type { Workbook } from '../engine/workbook';
import { sheetsCtxOf } from '../engine/sheets-ctx';
import type { Rand } from '../ids';
import { layoutIndex } from '../layout';
import {
  cellKey,
  emptySheet,
  splitCellKey,
  type Cell,
  type Sheet,
  type SheetLayout,
} from '../sheet';
import { SheetLimits } from '../sheet-limits';
import type { CellChange, LayoutChange } from '../store';
import { withFreeTableNames } from '../tables/table';
import { SheetName } from '../workbook/sheet-name';
import {
  SHEET_PARTS_LEFT,
  type FileLoss,
  type SheetFromFile,
  type SheetPartLeft,
  type SheetsFromFile,
  type WorkbookPartLeft,
} from './workbook-file';

/** Where File › Import puts a file (files-and-print.md "Import"). */
export const IMPORT_LOCATIONS = [
  'newSpreadsheet',
  'insertSheets',
  'replaceSpreadsheet',
  'replaceSheet',
  'appendRows',
  'atSelectedCell',
] as const;

export type ImportLocation = (typeof IMPORT_LOCATIONS)[number];

/** The locations that take the file's first sheet's cells alone (D593). */
export type CellsLocation = Extract<
  ImportLocation,
  'replaceSheet' | 'appendRows' | 'atSelectedCell'
>;

/** The spreadsheet the sheets join: its sheets' names and layouts, how many more it takes, whether it holds comments. */
export type JoinTarget = {
  titles: readonly string[];
  layouts: readonly SheetLayout[];
  room: number;
  comments: boolean;
};

/** The file's sheets ready to join, and what joining left behind. */
export type SheetsJoining = { sheets: SheetFromFile[]; losses: FileLoss[] };

// What the file holds for the whole workbook, left behind as its sheets join another (D591).
function workbookParts(made: SheetsFromFile): WorkbookPartLeft[] {
  const parts: WorkbookPartLeft[] = [];
  if (made.functions?.length) parts.push('named functions');
  if (made.kept) parts.push('kept content');
  return parts;
}

const lower = (name: string) => name.toLocaleLowerCase('en');

/**
 * The file's sheets made ready to join `into` (Insert New Sheet(s), Replace Spreadsheet, D591, D592): each name fitted
 * against the spreadsheet's and those before it, a named range whose name is taken left out, its tables given free
 * names, comments left out where none are held, and cut at the room left; each change named.
 */
export function sheetsToJoin(made: SheetsFromFile, into: JoinTarget): SheetsJoining {
  const losses: FileLoss[] = [];
  const taken = [...into.titles];
  const names = new Set(into.layouts.flatMap((l) => (l.names ?? []).map((n) => lower(n.name))));
  const layouts = [...into.layouts];
  const kept = made.sheets.slice(0, Math.max(0, into.room));
  if (kept.length < made.sheets.length)
    losses.push({ k: 'sheets_cut', kept: kept.length, had: made.sheets.length });
  const sheets = kept.map((sheet): SheetFromFile => {
    const title = SheetName.fit(sheet.title, taken);
    taken.push(title);
    if (title !== sheet.title) losses.push({ k: 'sheet_renamed', from: sheet.title, to: title });
    const free = (sheet.layout.names ?? []).filter((n) => {
      if (!names.has(lower(n.name))) return true;
      losses.push({ k: 'name_taken', name: n.name });
      return false;
    });
    for (const n of free) names.add(lower(n.name));
    const { names: _names, ...rest } = sheet.layout;
    const layout = withFreeTableNames(free.length ? { ...rest, names: free } : rest, layouts);
    layouts.push(layout);
    const threads = into.comments ? sheet.threads : undefined;
    const left = into.comments ? 0 : (sheet.threads?.length ?? 0);
    if (left > 0) losses.push({ k: 'threads_left', sheet: title, count: left });
    const { threads: _threads, ...base } = sheet;
    return { ...base, title, layout, ...(threads?.length ? { threads } : {}) };
  });
  const parts = workbookParts(made);
  if (parts.length > 0) losses.push({ k: 'workbook_left', parts });
  return { sheets, losses };
}

// Whether a sheet's layout holds a part beyond its cells.
const PART_HELD: Record<
  Exclude<SheetPartLeft, 'comments' | 'kept content'>,
  (l: SheetLayout) => boolean
> = {
  merges: (l) => !!l.merges?.length,
  sizes: (l) => !!(Object.keys(l.rowSize ?? {}).length || Object.keys(l.colSize ?? {}).length),
  'charts and pictures': (l) => !!l.objects?.length,
  filters: (l) => !!(l.filter || l.filterViews?.length),
  rules: (l) => !!(l.rules?.length || l.formatRules?.length || l.bands?.length),
  tables: (l) => !!l.tables?.length,
  'named ranges': (l) => !!l.names?.length,
  protections: (l) => !!l.protections?.length,
};

/** What a cells-only import leaves behind (D593): the file's other sheets and its first sheet's other parts. */
export function cellsOnlyLoss(made: SheetsFromFile): FileLoss | null {
  const first = made.sheets[0];
  if (!first) return null;
  const parts = SHEET_PARTS_LEFT.filter((part) => {
    if (part === 'comments') return !!first.threads?.length;
    if (part === 'kept content') return !!made.kept;
    return PART_HELD[part](first.layout);
  });
  const sheets = made.sheets.length - 1;
  return sheets > 0 || parts.length > 0 ? { k: 'cells_only', sheets, parts } : null;
}

// The file's first sheet as the sheet's own copied cells: its block from A1 to its last cell, and where its formulas
// resolve (the file's sheets, by their names).
function fileClip(
  made: SheetsFromFile,
): { clip: SheetClip; from: ReturnType<typeof sheetsCtxOf> } | null {
  const first = made.sheets[0];
  if (!first) return null;
  const ix = layoutIndex(first.layout);
  let rows = 0;
  let cols = 0;
  const placed = first.cells.flatMap((cell) => {
    const r = ix.rowPos.get(cell.r);
    const c = ix.colPos.get(cell.c);
    if (r === undefined || c === undefined) return [];
    rows = Math.max(rows, r + 1);
    cols = Math.max(cols, c + 1);
    return [{ r, c, cell }];
  });
  const cells: (Cell | null)[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => null),
  );
  for (const { r, c, cell } of placed)
    cells[r]![c] = {
      ...(cell.i ? { input: cell.i } : {}),
      ...(cell.f ? { format: cell.f } : {}),
      ...(cell.n !== undefined ? { note: cell.n } : {}),
    };
  const sheets = new Map<string, Sheet>(
    made.sheets.map((s) => [
      s.id,
      emptySheet({ id: s.id, tabId: '', title: s.title, layout: s.layout }),
    ]),
  );
  return {
    clip: {
      v: 1,
      rows,
      cols,
      cells,
      // Pasted as everything, never as values: no text form is read.
      values: [],
      from: { sheetId: first.id, r: 0, c: 0, range: '' },
    },
    from: sheetsCtxOf(sheets, first.id, SheetLimits.spreadsheet.input),
  };
}

/** The row under the last row holding a value or formula: where Append writes (D593); 0 for an empty sheet. */
export function appendRowOf(sheet: Sheet): number {
  const ix = layoutIndex(sheet.layout);
  let last = -1;
  for (const [key, cell] of sheet.cells) {
    if (!cell.input) continue;
    const r = ix.rowPos.get(splitCellKey(key).r);
    if (r !== undefined && r > last) last = r;
  }
  return last + 1;
}

// Every cell of the sheet emptied (value, format and note) but those the paste writes, and its merges taken away:
// Replace Current Sheet's first half (D593).
function emptied(
  sheet: Sheet,
  written: ReadonlySet<string>,
): { cells: CellChange[]; changes: LayoutChange[] } {
  const cells: CellChange[] = [];
  for (const key of sheet.cells.keys()) {
    if (written.has(key)) continue;
    const { r, c } = splitCellKey(key);
    cells.push({ r, c, i: null, f: null, n: null });
  }
  const changes: LayoutChange[] = sheet.layout.merges?.length ? [{ k: 'merges', merges: [] }] : [];
  return { cells, changes };
}

/**
 * The file's first sheet's cells written into sheet `sheetId` (D593): from A1 after emptying it (replaceSheet), from
 * column A under its last filled row (appendRows), or from `active` (atSelectedCell); as a paste of the sheet's own
 * cells, so the grid grows to its limits and formulas shift. Null when the sheet is not there or the file has none.
 */
export function importedCells(
  wb: Workbook,
  sheetId: string,
  location: CellsLocation,
  active: { r: number; c: number },
  made: SheetsFromFile,
  rand: Rand = Math.random,
): PasteResult | null {
  const sheet = wb.sheet(sheetId);
  const source = fileClip(made);
  if (!sheet || !source) return null;
  const at =
    location === 'replaceSheet'
      ? { r: 0, c: 0 }
      : location === 'appendRows'
        ? { r: appendRowOf(sheet), c: 0 }
        : active;
  const sel = { r1: at.r, c1: at.c, r2: at.r, c2: at.c };
  const pasted =
    source.clip.rows > 0
      ? pasteClip(wb, sheetId, sel, source.clip, 'all', rand, null, source.from)
      : { edits: [], range: sel, truncated: false };
  if (!pasted || location !== 'replaceSheet') return pasted;
  const written = new Set(
    pasted.edits.flatMap((e) =>
      e.write.kind === 'title' ? [] : (e.write.cells ?? []).map((ch) => cellKey(ch.r, ch.c)),
    ),
  );
  const clear = emptied(sheet, written);
  if (clear.cells.length === 0 && clear.changes.length === 0) return pasted;
  const write = clear.changes.length
    ? { kind: 'layout' as const, changes: clear.changes, cells: clear.cells }
    : { kind: 'cells' as const, cells: clear.cells };
  return { ...pasted, edits: [{ sheetId, write }, ...pasted.edits] };
}
