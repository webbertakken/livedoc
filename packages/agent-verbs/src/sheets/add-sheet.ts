// A new sheet in a spreadsheet for an agent (docs/specs/029-sheets/sheet-store.md "Agents", MCP add_sheet and
// `sheet add`): a sheet tab through the workbook's own door (add-workbook-sheet.ts), blank, filled from rows or CSV text
// read as typed from A1, or laid out from a design. Any other document is refused: a Sheet on a tab in Plan is
// retired (docs/specs/029-sheets/migration.md), and nothing makes one.
import type { ApiClient } from '@livedoc/api-client';
import {
  AGENT_LOCALE,
  NOBODY,
  applySheetWrite,
  formatRange,
  layoutIndex,
  splitCellKey,
  parseCsv,
  Workbook,
  writeRows,
  type AgentValue,
  type Rand,
  type Sheet,
  type SheetWrite,
} from '@livedoc/sheets';
import { apiRefusalOf } from '../plan/api-refusal';
import { rowsRefusal } from './sheet-refusals';
import { readSheetsState, type SheetRefusal } from './sheet-state';
import { addWorkbookSheet } from './add-workbook-sheet';
import { buildDesign, type SheetDesignInput } from './sheet-design';
import type { SheetChartOut } from './sheet-charts';

export interface AddSheetInput {
  // Its name, unique in the spreadsheet (the next free SheetN when absent).
  title?: string;
  // The first cells, from A1: rows of values, or CSV text (a tab-separated first line reads as TSV).
  rows?: AgentValue[][];
  csv?: string;
  // Or the sheet laid out as a template is (sheet-design.ts).
  design?: SheetDesignInput;
  // The sheet this one goes after, by name (last when absent).
  after?: string;
}

export type AddSheetResult =
  | {
      ok: true;
      tabId: string;
      sheetId: string;
      title: string;
      // The cells filled, in A1; null for a blank sheet.
      filled: string | null;
      // What a design laid out, where each block landed, and its charts.
      laidOut?: string;
      truncated: boolean;
      rev: number | null;
    }
  | SheetRefusal;

export type FirstCells = {
  writes: SheetWrite[];
  filled: string | null;
  truncated: boolean;
  // A design's line and charts, and the workbook it was laid out in (the charts' first read).
  laidOut?: { line: string; charts: SheetChartOut[]; wb: Workbook };
};

// The first cells as writes against the new sheet, read as typed in the agents' locale, or a design laid out on it.
export function firstCells(
  input: AddSheetInput,
  tabSheets: readonly Sheet[],
  blank: Sheet,
  rand: Rand,
): FirstCells | SheetRefusal {
  const wb = new Workbook({ sheets: [...tabSheets, blank], locale: AGENT_LOCALE });
  if (input.design) {
    const built = buildDesign(wb, blank.id, input.design, { dark: false }, rand);
    if (!built.ok) return built;
    let laid = blank;
    for (const w of built.writes) laid = applySheetWrite(laid, w, { now: 0, by: NOBODY }).sheet;
    wb.updateSheet(laid);
    const extent = filledExtent(laid);
    return {
      writes: built.writes,
      filled: extent,
      truncated: false,
      laidOut: { line: built.line, charts: built.charts, wb },
    };
  }
  const parsed = input.csv !== undefined ? parseCsv(input.csv) : null;
  const rows: AgentValue[][] | undefined = parsed?.rows ?? input.rows;
  if (!rows?.length || rows.every((r) => r.length === 0))
    return { writes: [], filled: null, truncated: !!parsed?.truncated };
  const made = writeRows(wb, blank.id, 'A1', rows, rand);
  // The blank sheet is in the workbook and A1 is a cell, so only a formula or a value too long is refused.
  if (!made.ok) return rowsRefusal(made);
  return {
    writes: [made.write],
    filled: made.range,
    truncated: made.truncated || !!parsed?.truncated,
  };
}

// The range a laid-out sheet fills, A1 to its last cell with an input, in A1.
function filledExtent(sheet: Sheet): string {
  const ix = layoutIndex(sheet.layout);
  let r2 = -1;
  let c2 = -1;
  for (const [key, cell] of sheet.cells) {
    if (!cell.input) continue;
    const { r, c } = splitCellKey(key);
    // A stored cell's row and column are the sheet's.
    r2 = Math.max(r2, ix.rowPos.get(r)!);
    c2 = Math.max(c2, ix.colPos.get(c)!);
  }
  // A design's heading is always written, so A1 at least.
  return formatRange({ r1: 0, c1: 0, r2: Math.max(0, r2), c2: Math.max(0, c2) });
}

/** Why add_sheet refuses a document that is no spreadsheet, and what to do instead. */
export const NOT_SPREADSHEET_ADD =
  'That document is no spreadsheet, and a sheet goes only in a spreadsheet. Make one with create_spreadsheet, or add a sheet to a spreadsheet by its documentId.';

export async function addSheet(
  api: ApiClient,
  documentId: string,
  input: AddSheetInput,
  client: 'mcp' | 'cli',
  rand: Rand = Math.random,
): Promise<AddSheetResult> {
  try {
    const state = await readSheetsState(api, documentId);
    if (!state.workbook) {
      console.info('[sheets] add_sheet refused not_spreadsheet', { client });
      return { ok: false, code: 'not_spreadsheet', message: NOT_SPREADSHEET_ADD };
    }
    return await addWorkbookSheet(api, documentId, state.sheets, input, client, rand);
  } catch (err) {
    const refusal = apiRefusalOf(err);
    if (!refusal) throw err;
    return { ok: false, ...refusal };
  }
}
