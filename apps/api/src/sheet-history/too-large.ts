// A write too large to keep (docs/specs/029-sheets/sheet-store.md "Trimming", D548): a deletion of rows or columns
// is judged by the cells it takes before it runs, so the log is never written only to be dropped. Rows are counted
// (their cells are found by the cell index); columns are judged by their share of the sheet's cells, as counting
// them would read the whole sheet.
import {
  SHEET_HISTORY_CELL_BYTES,
  SHEET_HISTORY_WRITE_MAX_BYTES,
  type SheetLayout,
  type SheetWrite,
} from '@livedoc/sheets';
import type { DocumentEnv } from '../types';

/** The most cells a write may take and still be kept: 16 MiB at 79 bytes a cell, about 212,000. */
export const SHEET_HISTORY_WRITE_MAX_CELLS = Math.floor(
  SHEET_HISTORY_WRITE_MAX_BYTES / SHEET_HISTORY_CELL_BYTES,
);

export async function deletionTooLarge(
  env: DocumentEnv,
  documentId: string,
  sheet: { id: string; layout: SheetLayout; cellCount: number },
  write: SheetWrite,
): Promise<boolean> {
  if (write.kind !== 'layout' || sheet.cellCount <= SHEET_HISTORY_WRITE_MAX_CELLS) return false;
  const rows = write.changes.flatMap((ch) => (ch.k === 'deleteRows' ? ch.ids : []));
  const cols = write.changes.flatMap((ch) => (ch.k === 'deleteCols' ? ch.ids : []));
  if (rows.length === 0 && cols.length === 0) return false;
  const colShare = cols.length / Math.max(1, sheet.layout.cols.length);
  let taken = Math.ceil(sheet.cellCount * colShare);
  if (rows.length > 0) {
    const row = await env.DOCUMENT_DB.prepare(
      `SELECT count(*) AS n FROM sheet_cells
        WHERE document_id = ? AND sheet_id = ? AND row_id IN (SELECT value FROM json_each(?))`,
    )
      .bind(documentId, sheet.id, JSON.stringify(rows))
      .first<{ n: number }>();
    taken += row?.n ?? 0;
  }
  const tooLarge = taken > SHEET_HISTORY_WRITE_MAX_CELLS;
  if (tooLarge) console.info('[sheet-history] write-too-large', { documentId, cells: taken });
  return tooLarge;
}
