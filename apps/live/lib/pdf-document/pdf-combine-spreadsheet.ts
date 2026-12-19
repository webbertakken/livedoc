// A spreadsheet written as PDF to join Combine files (docs/specs/035-pdf-documents/organising-pages.md "Combining
// files"): every sheet not hidden, in the sheet bar's order, laid out in the first sheet's print settings, as its
// Download > PDF lays out Print's Workbook (docs/specs/029-sheets/files-and-print.md "Print", D595), and written by
// the same writer, its charts and images drawn as pictures. Its sheets are read whole, as Take offline reads them.
import { resolvePrint, sheetFromJson, themeOf, workbookEngine } from '@livedoc/sheets';
import { apiLoadDocument } from '@/lib/api/documents';
import { fetchAllSheets } from '@/lib/api/sheets';
import { debugLog } from '@/lib/debug-log';
import { printDocument } from '@/lib/spreadsheet/print/print-document';
import {
  browserObjectDrawing,
  canvasMeasure,
  writeSheetsPdf,
} from '@/lib/spreadsheet/print/print-pdf';
import { sheetsInBarOrder } from '@/lib/spreadsheet/sheets-in-bar-order';
import type { CombineDocumentSource } from './pdf-combine-documents';

/** The name a spreadsheet with none prints under, as its own print names it. */
const UNTITLED_SPREADSHEET = 'Untitled spreadsheet';

/** The spreadsheet's PDF; null where it makes none (nothing to print, too many pages, the writer refused). */
export async function combineSpreadsheetPdf(
  source: CombineDocumentSource,
  now: () => Date = () => new Date(),
): Promise<Uint8Array<ArrayBuffer> | null> {
  const { ownerId, documentId } = source;
  const document = await apiLoadDocument(ownerId, documentId);
  if (!document?.workbook) throw new Error('not a spreadsheet');
  const record = document.workbook;
  const sheets = await fetchAllSheets({ ownerId, documentId, shareCode: null, tabId: null });
  const wb = workbookEngine(sheets.map(sheetFromJson), record);
  const shown = sheetsInBarOrder(
    wb,
    document.tabs.map((tab) => tab.id),
  );
  const first = shown[0];
  if (!first) {
    debugLog('[pdf] combine-spreadsheet-empty');
    return null;
  }
  const locale = wb.locale;
  const font = themeOf(record.settings.theme).font;
  // The theme's face measured as drawn: a served face loads only when asked for.
  await globalThis.document?.fonts?.load(`10px "${font}"`).catch(() => []);
  const stamp = now();
  const title = document.name.trim() || UNTITLED_SPREADSHEET;
  const printed = printDocument({
    wb,
    what: 'workbook',
    sheetIds: shown.map((sheet) => sheet.id),
    selection: null,
    resolved: resolvePrint(first.layout.print, locale),
    font,
    title,
    date: stamp.toLocaleDateString(locale),
    time: stamp.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
    measure: canvasMeasure(),
  });
  if (!printed.ok || printed.count === 0) {
    debugLog(`[pdf] combine-spreadsheet-unprinted pages=${printed.count}`);
    return null;
  }
  const pdf = await writeSheetsPdf(
    printed,
    title,
    browserObjectDrawing({ ownerId, documentId, shareCode: null }),
  );
  return pdf.ok ? pdf.bytes : null;
}
