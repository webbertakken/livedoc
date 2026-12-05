// Sheets' inputs as a search text reads them (docs/specs/013-workspace/content-search.md "What is searched"): each
// sheet's rows in their order, a page at a time, read only until the text is full, since what lies past the cap is
// never found. A sheet of a million cells costs its room's outbox no more than one of a few thousand.
import { sheetSearchInputs } from '@livedoc/sheets';
import type { DocumentEnv } from '../types';
import { SEARCH_TEXT_MAX_CHARS } from './content-search';
import { readRowPage, rowPageJson } from './sheet-pages';
import { sheetHeadsByIds } from './sheets';

// The rows read at a time: at 26 filled columns about 26,000 cells, enough for the cap in one page of most sheets.
// 200 to 5,000 (a row page's most, SHEET_PAGE_ROWS).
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
    let from = 0;
    let at = head;
    while (chars < SEARCH_TEXT_MAX_CHARS && from < at.layout.rows.length) {
      const page = await readRowPage(
        env,
        documentId,
        head.id,
        { from, to: from + SHEET_SEARCH_PAGE_ROWS },
        at,
      );
      if (page === null || page === 'busy') {
        console.warn('[search] sheet.inputs.unread', { sheetId: head.id, from, page });
        break;
      }
      for (const text of sheetSearchInputs([rowPageJson(page)])) {
        if (chars >= SEARCH_TEXT_MAX_CHARS) break;
        inputs.push(text);
        // Joined by a newline; a blank input is left out of the text, so it fills nothing.
        if (text.trim() !== '') chars += text.length + 1;
      }
      at = page.head;
      from = page.span.to;
    }
    console.info('[search] sheet.inputs.read', {
      sheetId: head.id,
      rows: Math.min(from, at.layout.rows.length),
      of: at.layout.rows.length,
    });
  }
  return inputs;
}
