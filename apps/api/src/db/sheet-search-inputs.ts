// Sheets' inputs as a search text reads them (docs/specs/013-workspace/content-search.md "What is searched"): each
// sheet's rows that hold cells, in their order, a page at a time, read only until the text is full, since what lies
// past the cap is never found. A sheet of a million cells costs its room's outbox little more than one of a few
// thousand, and a million empty rows cost nothing. A write landing between pages re-queues the tab, so the pages need
// not be read at one rev.
import { sheetSearchInputs } from '@livedoc/sheets';
import type { DocumentEnv } from '../types';
import { SEARCH_TEXT_MAX_CHARS } from './content-search';
import { CELL_COLUMNS, headToJson, sheetHeadsByIds, usedSheetRows, type CellRow } from './sheets';

// The rows holding cells read at a time: at 26 filled columns about 26,000 cells, enough for the cap in one page of
// most sheets. 200 to 5,000 (a row page's most, SHEET_PAGE_ROWS).
export const SHEET_SEARCH_PAGE_ROWS = 1_000;

/** The inputs of the named sheets, in a whole read's order, until they fill a search text. */
export async function readSheetSearchInputs(
  env: DocumentEnv,
  documentId: string,
  sheetIds: readonly string[],
): Promise<string[]> {
  const inputs: string[] = [];
  let chars = 0;
  for (const head of await sheetHeadsByIds(env, documentId, sheetIds)) {
    const held = await usedSheetRows(env, documentId, head.id);
    const rows = head.layout.rows.filter((id) => held.has(id));
    let read = 0;
    while (chars < SEARCH_TEXT_MAX_CHARS && read < rows.length) {
      const ids = rows.slice(read, read + SHEET_SEARCH_PAGE_ROWS);
      const cells = await env.DOCUMENT_DB.prepare(
        `SELECT ${CELL_COLUMNS} FROM sheet_cells c
          WHERE c.document_id = ? AND c.sheet_id = ? AND c.row_id IN (SELECT value FROM json_each(?))`,
      )
        .bind(documentId, head.id, JSON.stringify(ids))
        .all<CellRow>();
      for (const text of sheetSearchInputs([headToJson(head, cells.results ?? [])])) {
        if (chars >= SEARCH_TEXT_MAX_CHARS) break;
        inputs.push(text);
        // Joined by a newline; a blank input is left out of the text, so it fills nothing.
        if (text.trim() !== '') chars += text.length + 1;
      }
      read += ids.length;
    }
    console.info('[search] sheet.inputs.read', { sheetId: head.id, rows: read, of: rows.length });
  }
  return inputs;
}
