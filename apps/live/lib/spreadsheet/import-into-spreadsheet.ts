// File › Import's read of a file into the open spreadsheet (docs/specs/029-sheets/files-and-print.md "Import"): the
// file read under the office packages' guards with the dialog's text options, its pictures stored in the importer's
// gallery first when its sheets come whole (D628), or its words for a refusal. What the import then does with the
// sheets is the location's: the sheet bar's for sheets, the grid's for cells.
import {
  fileOpenRefusalWords,
  importReport,
  importReportLine,
  picturesPlaced,
  readSpreadsheetFile,
  SPREADSHEET_FILE_BYTES_MAX,
  type FileLoss,
  type SheetsFromFile,
  type SpreadsheetFileRead,
  type TextImport,
} from '@livedoc/sheets/files';
import { debugLog } from '@/lib/debug-log';
import { isOfflineIdSync } from '@/lib/offline/offline-ids';
import { keepImportReport } from '@/lib/office/import-report-handoff';
import { workbookMadeHere } from './spreadsheet-document';
import { spreadsheetPictureStore } from './spreadsheet-picture-store';
import { spreadsheetNameFor } from './open-spreadsheet-file';

export type ImportRead =
  { ok: true; name: string; read: SpreadsheetFileRead } | { ok: false; message: string };

/** The file read for an import into the spreadsheet; a refusal in the words File › Open says it with. */
export async function readImportFile(file: File, text: TextImport): Promise<ImportRead> {
  if (file.size > SPREADSHEET_FILE_BYTES_MAX) {
    debugLog('[workbook] import refused', { rejection: 'package_too_large', size: file.size });
    return { ok: false, message: fileOpenRefusalWords('package_too_large') };
  }
  const name = spreadsheetNameFor(file.name);
  const read = await readSpreadsheetFile(
    { fileName: file.name, name, bytes: new Uint8Array(await file.arrayBuffer()), text },
    workbookMadeHere(),
    { log: debugLog },
  );
  if (typeof read === 'string') {
    debugLog('[workbook] import refused', { rejection: read });
    return { ok: false, message: fileOpenRefusalWords(read) };
  }
  return { ok: true, name, read };
}

/**
 * The file's sheets with their pictures stored in the importer's gallery (or left out, named), for the sheets to be
 * made holding them (D628).
 */
export async function withPicturesStored(
  made: SheetsFromFile,
  place: { ownerId: string; documentId: string },
): Promise<SheetsFromFile> {
  const pictures = made.pictures ?? [];
  if (pictures.length === 0) return made;
  const losses = [...made.losses];
  // A spreadsheet in This Browser holds no pictures: they are left out, named.
  const store = isOfflineIdSync(place.documentId)
    ? null
    : spreadsheetPictureStore(async () =>
        (await import('@/lib/import-images/browser')).createBrowserImportImageSession(place),
      );
  const placed = await picturesPlaced(made.sheets, pictures, store, losses);
  debugLog('[workbook] pictures stored', {
    read: pictures.length,
    placed: placed.placed,
    left: placed.left,
  });
  return { ...made, sheets: placed.sheets, losses };
}

/** What the import left behind, kept to show once on this spreadsheet (files-and-print.md "The import report"). */
export function keepImportedReport(documentId: string, name: string, losses: readonly FileLoss[]) {
  const report = importReport(losses);
  debugLog('[workbook] import report', { kinds: report.map((line) => line.k) });
  if (report.length > 0)
    keepImportReport(documentId, { name, lines: report.map(importReportLine), imported: true });
}
