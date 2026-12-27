// A sheet of a spreadsheet in This Browser as another document's dashboard reads it (docs/specs/029-sheets/
// plan-links.md "Reading a sheet from another document"): the api's own answer, worked out here from the record, so a
// board in This Browser shows the spreadsheet made beside it with no request. Asked with the version it holds, an
// unchanged one works nothing out. Loaded only for such a link, as it carries the engine.
import type { WorkbookLinkResponse } from '@livedoc/api-schema';
import { linkedSheet, sheetFromJson, workbookEngine } from '@livedoc/sheets';
import { debugLog } from '../debug-log';
import { offlineFetchSheets } from './offline-sheets';
import { offlineGetRecord } from './offline-store';
import { fillOfflineCards } from './offline-workbook-file';

/** The link's answer, or null where this browser holds no such spreadsheet (in the Trash too). */
export async function offlineWorkbookLink(
  documentId: string,
  sheetId: string,
  since: string | null,
  ownerId: string,
): Promise<WorkbookLinkResponse | null> {
  const rec = await offlineGetRecord(documentId);
  if (!rec?.workbook || rec.trashedAt !== undefined) return null;
  const stored = await offlineFetchSheets(documentId, null);
  const version = JSON.stringify([rec.savedAt, stored.map((s) => [s.id, s.rev, s.updatedAt])]);
  if (since === version) return { unchanged: true, version };
  const engine = workbookEngine(stored.map(sheetFromJson), rec.workbook);
  await fillOfflineCards(engine, rec.workbook, ownerId);
  debugLog('[workbook] offline link read', { sheets: stored.length });
  return {
    version,
    name: rec.name,
    locale: rec.workbook.settings.locale,
    sheets: stored.filter((s) => !s.layout.hidden).map((s) => ({ id: s.id, title: s.title })),
    sheet: sheetId ? linkedSheet(engine, sheetId) : null,
  };
}
