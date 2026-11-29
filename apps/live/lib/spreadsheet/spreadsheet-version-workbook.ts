// A spreadsheet's version as the browser draws it (docs/specs/029-sheets/review.md "Version history";
// sheet-store.md "The history's api"): the workbook now with each thing the version's read says differs put back, laid
// over a copy of the sheets, never the live ones; and the cells it changed, by sheet, in their writers' colours. Pure.
import type { SheetVersionReadDto } from '@livedoc/api-schema';
import {
  cellKey,
  WorkbookRecord,
  type CellFormat,
  type CellInput,
  type SheetCellJson,
  type SheetJson,
  type SheetLayout,
} from '@livedoc/sheets';
import { VERSION_NO_COLOUR } from '@/lib/office/office-version-list';

const COLOUR = /^#[0-9a-f]{6}$/i;

function parsed<T>(text: string | null): T | undefined {
  if (text === null) return undefined;
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
}

// A cell as it was, as a sheet holds it: its stored input and format read, its note kept.
function cellAsWas(
  r: string,
  c: string,
  was: { input: string | null; format: string | null; note: string | null },
): SheetCellJson {
  const i = parsed<CellInput>(was.input);
  const f = parsed<CellFormat>(was.format);
  return {
    r,
    c,
    ...(i !== undefined ? { i } : {}),
    ...(f !== undefined ? { f } : {}),
    ...(typeof was.note === 'string' ? { n: was.note } : {}),
  };
}

/** The version's sheets in its tab order, each laid from the sheet now (or as stored, deleted since), and the ids of
 *  those deleted for good since, which cannot be drawn. A sheet `now` lacks is left out. */
export function versionSheets(
  now: ReadonlyMap<string, SheetJson>,
  read: SheetVersionReadDto,
): { sheets: SheetJson[]; gone: string[] } {
  const sheets: SheetJson[] = [];
  const gone: string[] = [];
  for (const { id, title } of read.shape) {
    const delta = read.sheets[id];
    if (delta?.gone) {
      gone.push(id);
      continue;
    }
    const base = delta?.stored ?? now.get(id);
    if (!base) continue;
    if (!delta) {
      sheets.push({ ...base, title });
      continue;
    }
    const cells = new Map(base.cells.map((c) => [cellKey(c.r, c.c), c]));
    for (const { r, c, was } of delta.cells) {
      if (was) cells.set(cellKey(r, c), cellAsWas(r, c, was));
      else cells.delete(cellKey(r, c));
    }
    const layout: SheetLayout = {
      ...(delta.layout !== undefined
        ? (parsed<SheetLayout>(delta.layout) ?? base.layout)
        : base.layout),
      rows: delta.rows ?? base.layout.rows,
      cols: delta.cols ?? base.layout.cols,
    };
    sheets.push({ ...base, title: delta.title ?? base.title, layout, cells: [...cells.values()] });
  }
  return { sheets, gone };
}

/** The cells the version changed since the one before it, by sheet: each cell's key and its writer's colour. */
export function versionChanges(read: SheetVersionReadDto): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  for (const { sheetId, r, c, editor } of read.changes) {
    let cells = out.get(sheetId);
    if (!cells) out.set(sheetId, (cells = new Map<string, string>()));
    cells.set(
      cellKey(r, c),
      editor.color && COLOUR.test(editor.color) ? editor.color : VERSION_NO_COLOUR,
    );
  }
  return out;
}

/** The workbook's record as it was: its settings and named functions where the version's read says they differ. */
export function versionWorkbookRecord(
  now: WorkbookRecord,
  read: SheetVersionReadDto,
): WorkbookRecord {
  if (!read.workbook) return now;
  const was = WorkbookRecord.read({
    ...now,
    settings: parsed(read.workbook.settings),
    functions: parsed(read.workbook.functions) ?? [],
  });
  return was ?? now;
}
