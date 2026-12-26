// Making a spreadsheet from a start (docs/specs/029-sheets/plan-links.md "Starts and tours"): blank as New ›
// Spreadsheet makes it, filled from a sheet template, or from a dropped file as File › Open opens it. Loaded on
// demand: a template is built by the engine.
import {
  makeSheetId,
  spreadsheetSheetFromTemplate,
  WORKBOOK_FIRST_SHEET_NAME,
  workbookSheetLayout,
  type SheetTemplateId,
} from '@livedoc/sheets';
import { debugLog } from '@/lib/debug-log';
import type { SaveLocationId } from '@/lib/save-locations';
import {
  createSpreadsheet,
  SPREADSHEET_NAME_MAX,
  type NewSpreadsheetSheet,
  type SpreadsheetPlace,
} from './create-spreadsheet';
import { SPREADSHEET_MAKE_FAILED, type MadeSpreadsheet } from './spreadsheet-made';

/** What the spreadsheet starts from. */
export type SpreadsheetStart =
  | { kind: 'blank' }
  | { kind: 'template'; template: SheetTemplateId }
  | { kind: 'file'; file: File };

/** The one sheet a blank or template start makes, or null when a template's design cannot be read. */
export function startSheet(
  start: Exclude<SpreadsheetStart, { kind: 'file' }>,
  now: number,
): NewSpreadsheetSheet | null {
  const id = makeSheetId();
  if (start.kind === 'blank')
    return { id, title: WORKBOOK_FIRST_SHEET_NAME, layout: workbookSheetLayout() };
  const made = spreadsheetSheetFromTemplate({ id, tabId: '', template: start.template, now });
  return made ? { id, ...made } : null;
}

/**
 * A spreadsheet from `start`, named `name` (a file keeps its own), in `place`, stored `where`. Never throws: a failure is logged and
 * answered with the words to show; a file's refusal its own (files-and-print.md "Import").
 */
export async function makeSpreadsheet(
  ownerId: string,
  {
    start,
    name,
    place,
    where,
  }: { start: SpreadsheetStart; name: string; place: SpreadsheetPlace; where: SaveLocationId },
): Promise<MadeSpreadsheet> {
  try {
    if (start.kind === 'file') {
      const { openSpreadsheetFile, spreadsheetNameFor } = await import('./open-spreadsheet-file');
      const opened = await openSpreadsheetFile(ownerId, start.file, where, undefined, place);
      if (!opened.ok) {
        console.warn('[sheets] spreadsheet.make_refused', { from: 'Import' });
        return opened;
      }
      debugLog('[sheets] spreadsheet.made', { from: 'Import' });
      return {
        ok: true,
        documentId: opened.documentId,
        name: spreadsheetNameFor(start.file.name),
        imported: opened.imported,
        from: 'Import',
      };
    }
    const sheet = startSheet(start, Date.now());
    if (!sheet) throw new Error('template design unreadable');
    const documentId = await createSpreadsheet(ownerId, { name, sheet, place, where });
    const from = start.kind === 'blank' ? 'Blank' : 'Template';
    debugLog('[sheets] spreadsheet.made', { from });
    return { ok: true, documentId, name: name.slice(0, SPREADSHEET_NAME_MAX), from };
  } catch (error) {
    console.warn('[sheets] spreadsheet.make_failed', { from: start.kind, reason: String(error) });
    return { ok: false, message: SPREADSHEET_MAKE_FAILED };
  }
}
