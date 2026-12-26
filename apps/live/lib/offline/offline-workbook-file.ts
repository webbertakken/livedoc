// An offline spreadsheet's file (docs/specs/029-sheets/files-and-print.md "Downloading", sheet-store.md "Offline
// documents"): written in this browser from the sheets its record holds, as the api writes a stored one, so a download
// never needs the server; in the other standard, a converted copy (files-and-print.md "Download"). Its card functions
// ask the cards' document once, with the downloader's own access (plan-links.md "The `CARD` functions"). Loaded only
// for that download, as it carries the engine and the file writer.
import { downloadFileName } from '@livedoc/office-packages';
import {
  CARDS_DENIED,
  CARDS_UNSET,
  sheetFromJson,
  type Workbook,
  type WorkbookRecord,
} from '@livedoc/sheets';
import { workbookEngine } from '@livedoc/sheets';
import { writeSheetText, writeWorkbook } from '@livedoc/sheets/files';
import { cardSourceOfHeld } from '@/components/sheets/sheet-engine-hosts';
import { fetchPlanCards } from '../api/plan-cards';
import type { DownloadFormat } from '../api/workbook';
import { ApiError } from '../api/core';
import { UNTITLED_SPREADSHEET } from '../spreadsheet/spreadsheet-name';
import { debugLog } from '../debug-log';
import { offlineFetchSheets } from './offline-sheets';
import { offlineGetRecord } from './offline-store';

/** Which sheet a CSV or TSV writes, and who downloads (whose access reads the cards). */
export type OfflineWorkbookFileAsk = { tabId?: string; ownerId?: string };

export async function offlineWorkbookFile(
  documentId: string,
  format: DownloadFormat,
  { tabId = '', ownerId }: OfflineWorkbookFileAsk = {},
): Promise<{ blob: Blob; fileName: string }> {
  const rec = await offlineGetRecord(documentId);
  if (!rec?.workbook) throw new ApiError('workbook file', 404, 'workbook_not_found');
  const sheets = (await offlineFetchSheets(documentId, null)).map(sheetFromJson);
  const engine = workbookEngine(sheets, rec.workbook);
  await fillOfflineCards(engine, rec.workbook, ownerId);
  // The open sheet as CSV or TSV, as the api writes it (files-and-print.md "Download", D118).
  if (format === 'csv' || format === 'tsv') {
    const text = writeSheetText(sheets, rec.workbook, tabId, format === 'csv' ? ',' : '\t', engine);
    if (!text) throw new ApiError('workbook file', 404, 'sheet_not_found');
    debugLog('[workbook] offline sheet file written', { format, chars: text.text.length });
    return {
      blob: new Blob([text.text], { type: TEXT_MEDIA_TYPES[format] }),
      fileName: downloadFileName(
        `${rec.name || UNTITLED_SPREADSHEET} - ${text.title}`,
        format,
        UNTITLED_SPREADSHEET,
      ),
    };
  }
  // Its kept content goes into files of its standard only (standard-mapping.md "Unknown content", D109).
  const written = writeWorkbook(
    sheets,
    rec.workbook,
    rec.name,
    format,
    rec.kept,
    undefined,
    undefined,
    engine,
  );
  debugLog('[workbook] offline file written', {
    format,
    sheets: sheets.length,
    bytes: written.data.byteLength,
    losses: written.losses.length,
  });
  return {
    blob: new Blob([written.data], { type: MEDIA_TYPES[format] }),
    fileName: downloadFileName(rec.name, format, UNTITLED_SPREADSHEET),
  };
}

// Gives `engine` its cards when any formula reads them: #REF! with none named or none the downloader may open; an ask
// that fails leaves them unread (Loading…), logged.
export async function fillOfflineCards(
  engine: Workbook,
  workbook: WorkbookRecord,
  ownerId: string | undefined,
): Promise<void> {
  if (!engine.usesCards()) return;
  const documentId = workbook.settings.cardsDocument;
  if (!documentId) {
    engine.setCards(cardSourceOfHeld({ unavailable: CARDS_UNSET }));
    return;
  }
  if (!ownerId) {
    console.warn('[workbook] offline cards failed', { documentId, error: 'no owner' });
    return;
  }
  try {
    const answer = await fetchPlanCards(ownerId, documentId);
    engine.setCards(
      cardSourceOfHeld(answer.kind === 'read' ? answer.cards : { unavailable: CARDS_DENIED }),
    );
    debugLog('[workbook] offline cards read', { documentId, kind: answer.kind });
  } catch (error) {
    console.warn('[workbook] offline cards failed', { documentId, error: String(error) });
  }
}

const MEDIA_TYPES = {
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  fods: 'application/vnd.oasis.opendocument.spreadsheet-flat-xml',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;

const TEXT_MEDIA_TYPES = {
  csv: 'text/csv;charset=utf-8',
  tsv: 'text/tab-separated-values;charset=utf-8',
} as const;
