// A cell's edit history (docs/specs/029-sheets/review.md "A cell's edit history"): its records, newest first, each
// the cell as it was before a write, so each write left what the record after it holds (the current cell for the
// newest). The oldest record's own content was left by a write the history no longer holds, or none (it was empty).
import { SHEET_EDIT_HISTORY_MAX_STEPS } from '@livedoc/sheets';
import type { SheetCellHistoryDto, SheetCellHistoryStepDto } from '@livedoc/api-schema';
import { cellFormatSql } from '../db/sheet-styles';
import type { DocumentEnv } from '../types';

type Cell = { input: string | null; format: string | null; note: string | null };
type Record_ = Cell & {
  seq: number;
  existed: number;
  at: number | null;
  by_key: string | null;
  by_name: string | null;
  by_color: string | null;
};

const what = (cell: Cell | null, before: Cell | null): SheetCellHistoryStepDto['what'] => {
  if (!cell) return 'cleared';
  if (cell.input !== (before?.input ?? null)) return 'value';
  if (cell.format !== (before?.format ?? null)) return 'format';
  return cell.note !== (before?.note ?? null) ? 'note' : 'value';
};

export async function readCellHistory(
  env: DocumentEnv,
  documentId: string,
  sheetId: string,
  rowId: string,
  colId: string,
): Promise<SheetCellHistoryDto> {
  const [records, current] = await Promise.all([
    env.DOCUMENT_DB.prepare(
      `SELECT c.seq, c.existed, c.input, ${cellFormatSql('c')} AS format, c.note,
              w.at, w.by_key, w.by_name, w.by_color
         FROM sheet_history_cells c
         LEFT JOIN sheet_history_writes w ON w.document_id = c.document_id AND w.seq = c.seq
        WHERE c.document_id = ? AND c.sheet_id = ? AND c.row_id = ? AND c.col_id = ?
        ORDER BY c.seq DESC LIMIT ?`,
    )
      .bind(documentId, sheetId, rowId, colId, SHEET_EDIT_HISTORY_MAX_STEPS)
      .all<Record_>(),
    env.DOCUMENT_DB.prepare(
      `SELECT c.input, ${cellFormatSql('c')} AS format, c.note FROM sheet_cells c
        WHERE c.document_id = ? AND c.sheet_id = ? AND c.row_id = ? AND c.col_id = ?`,
    )
      .bind(documentId, sheetId, rowId, colId)
      .first<Cell>(),
  ]);
  const rows = records.results;
  const steps: SheetCellHistoryStepDto[] = [];
  let left: Cell | null = current ?? null;
  for (const r of rows) {
    const before: Cell | null = r.existed
      ? { input: r.input, format: r.format, note: r.note }
      : null;
    steps.push({
      at: r.at ?? null,
      editor: { key: r.by_key, name: r.by_name, color: r.by_color },
      what: what(left, before),
      cell: left,
    });
    left = before;
  }
  // The oldest record held content a write no longer kept left: earlier edits are not kept.
  const oldest = rows[rows.length - 1];
  return { steps, trimmed: rows.length === SHEET_EDIT_HISTORY_MAX_STEPS || !!oldest?.existed };
}
