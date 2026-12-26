// File › Open (docs/specs/029-sheets/spreadsheet.md "Making a spreadsheet"): a file from the computer becomes a new
// spreadsheet through the flow the agents' `livedoc spreadsheet import` shares (`importSpreadsheetFile`,
// files-and-print.md "Import", D274); here are the browser's requests or its own store, its words for a refusal, and the import report
// handed to the spreadsheet it made.
import { NOBODY, type WorkbookFormat } from '@livedoc/sheets';
import {
  fileOpenRefusalWords,
  importReportLine,
  importSpreadsheetFile,
  nameFromFile,
  SPREADSHEET_FILE_BYTES_MAX,
  threadBatches,
  type ImportedFormat,
  type SpreadsheetFilePort,
  type TextImport,
} from '@livedoc/sheets/files';
import { apiDeleteDocument } from '@/lib/api-client';
import { writeSheet, type SheetsScope } from '@/lib/api/sheets';
import { sendKept } from '@/lib/api/workbook-kept';
import { postSheetThreadsFromFile } from '@/lib/api/sheet-threads';
import { debugLog } from '@/lib/debug-log';
import { keepImportReport } from '@/lib/office/import-report-handoff';
import { makeDocument } from '@/lib/new-document/make-document';
import { isOfflineLocation, type SaveLocationId } from '@/lib/save-locations';
import { newSheetTab, workbookMadeHere } from './spreadsheet-document';
import { spreadsheetPictureStore } from './spreadsheet-picture-store';
import { UNTITLED_SPREADSHEET } from './spreadsheet-name';

/** What File › Open and File › Import take: the formats a spreadsheet opens from (files-and-print.md "Import"). */
export const SPREADSHEET_FILE_ACCEPT = [
  '.ods',
  '.fods',
  '.xlsx',
  '.xlsm',
  '.csv',
  '.tsv',
  '.txt',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/tab-separated-values',
  'text/plain',
].join(',');

/** A file format as telemetry names it (`Spreadsheet · Imported`, `Exported`). */
export const SPREADSHEET_FILE_TELEMETRY = {
  ods: 'Ods',
  fods: 'Fods',
  xlsx: 'Xlsx',
  csv: 'Csv',
  tsv: 'Tsv',
} as const;

export type OpenedSpreadsheet =
  | { ok: true; documentId: string; format: WorkbookFormat; imported: ImportedFormat }
  | { ok: false; message: string };

/** The spreadsheet's name from the file's: its name without the extension, else an untitled one's. */
export function spreadsheetNameFor(fileName: string): string {
  return nameFromFile(fileName) || UNTITLED_SPREADSHEET;
}

/** What the title row says while a file is sent (files-and-print.md "A file sent in parts"). */
export function openingNotice(name: string, share: number): string {
  return `Opening “${name}”… ${Math.floor(Math.min(1, Math.max(0, share)) * 100)}%`;
}

/** How far a file is sent, from 0 to 1 (files-and-print.md "A file sent in parts"). */
export type OpenProgress = (share: number) => void;

// Where the shared flow stores the spreadsheet: on LiveDoc, or in this browser, the parts stored unchecked, as an
// import's are. One in This Browser holds no pictures and no comments (offline-mode.md "What is made from a
// document"), so neither has anywhere to go.
function browserPort(
  ownerId: string,
  where: SaveLocationId,
  place: { folderId?: string },
): SpreadsheetFilePort {
  const sent = !isOfflineLocation(where);
  const scopeOf = (documentId: string): SheetsScope => ({
    ownerId,
    documentId,
    shareCode: null,
    tabId: null,
  });
  let scope: SheetsScope | null = null;
  return {
    create: async ({ documentId, name, record, sheets }) => {
      scope = scopeOf(documentId);
      await makeDocument(
        ownerId,
        {
          id: documentId,
          name,
          tabs: sheets.map((sheet) => newSheetTab(sheet.tabId, sheet.title)),
          sheets: sheets.map(({ id, tabId, title, layout, cells }) => ({
            id,
            tabId,
            title,
            layout,
            cells,
          })),
          workbook: record,
          // Plan's starts file it beside the Plan document (plan-links.md "Starts and tours").
          ...(place.folderId !== undefined ? { folderId: place.folderId } : {}),
        },
        where,
      );
    },
    write: async (sheetId, write) => {
      await writeSheet(scope!, sheetId, { write, unchecked: true }, NOBODY);
    },
    keep: async (kept) =>
      sent
        ? sendKept(scope!, kept)
        : (await import('@/lib/offline/offline-sheets')).offlineKeepContent(
            scope!.documentId,
            kept,
          ),
    // An opened file's comment threads, in parts (standard-mapping.md "Comments in the file").
    threads: sent
      ? async (sheetId, threads) => {
          for (const batch of threadBatches(threads))
            await postSheetThreadsFromFile(scope!, sheetId, batch);
        }
      : null,
    bin: (documentId) => apiDeleteDocument(ownerId, documentId),
    // Into the opener's gallery through the import image pipeline, loaded with the first picture (D628).
    storePicture: sent
      ? spreadsheetPictureStore(async () =>
          (await import('@/lib/import-images/browser')).createBrowserImportImageSession({
            ownerId,
            documentId: null,
            offline: false,
          }),
        )
      : null,
    log: debugLog,
  };
}

export async function openSpreadsheetFile(
  ownerId: string,
  file: File,
  // Where the new spreadsheet is stored (docs/specs/006-document/offline-mode.md "What is made from a document").
  where: SaveLocationId,
  onProgress: OpenProgress = () => {},
  // Where Plan's starts file it, and File › Import's text options (D590).
  opts: { folderId?: string; text?: TextImport } = {},
): Promise<OpenedSpreadsheet> {
  // A file past the package's budget is refused before its bytes are read (files-and-print.md "Import security").
  if (file.size > SPREADSHEET_FILE_BYTES_MAX) {
    debugLog('[workbook] refused', { rejection: 'package_too_large', size: file.size });
    return { ok: false, message: fileOpenRefusalWords('package_too_large') };
  }
  const name = spreadsheetNameFor(file.name);
  const opened = await importSpreadsheetFile(
    {
      fileName: file.name,
      name,
      bytes: new Uint8Array(await file.arrayBuffer()),
      ...(opts.text ? { text: opts.text } : {}),
    },
    // Its locale reads the formats a file leaves to the reader's (Excel's short date).
    workbookMadeHere(),
    browserPort(ownerId, where, opts),
    onProgress,
  );
  if (!opened.ok) return { ok: false, message: fileOpenRefusalWords(opened.rejection) };
  // What the file left behind, shown once on the spreadsheet it made (files-and-print.md "The import report").
  if (opened.report.length > 0)
    keepImportReport(opened.documentId, { name, lines: opened.report.map(importReportLine) });
  return {
    ok: true,
    documentId: opened.documentId,
    format: opened.format,
    imported: opened.imported,
  };
}
