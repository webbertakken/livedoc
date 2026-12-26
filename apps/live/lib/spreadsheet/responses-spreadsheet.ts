// A form's new responses spreadsheet (docs/specs/029-sheets/plan-links.md "Form responses", D506): "<Form> Responses"
// with one sheet, "Form Responses 1", as Google names it, connected to the form with the maker's own access before
// anything names it. A spreadsheet made but not connected is binned, so nothing half-made is left behind. The form
// builder's New Spreadsheet and the starters that answer into a sheet share it. A form in This Browser takes no
// responses, so nothing is made for one: its heading would travel for nothing.
import { RESPONSES_SHEET_NAME, responsesSpreadsheetName } from '@livedoc/forms';
import { makeSheetId, workbookSheetLayout } from '@livedoc/sheets';
import { apiDeleteDocument } from '@/lib/api-client';
import { connectFormToSheet } from '@/lib/api/workbook-link';
import { debugLog } from '@/lib/debug-log';
import { saveLocationBeside } from '@/lib/new-document/new-document-location';
import { createSpreadsheet, type SpreadsheetPlace } from './create-spreadsheet';

/** Where a form's responses go once connected: the spreadsheet and its sheet. */
export type ResponsesSheet = { documentId: string; sheetId: string };

/**
 * Makes "<heading> Responses" in `place` and connects the form (its document and Form tab) to its sheet. Throws when
 * either fails, the spreadsheet binned when it was made but not connected.
 */
export async function makeResponsesSpreadsheet(
  ownerId: string,
  {
    heading,
    form,
    place,
  }: { heading: string; form: { documentId: string; tabId: string }; place: SpreadsheetPlace },
): Promise<ResponsesSheet> {
  const where = await saveLocationBeside(form.documentId);
  if (where !== 'livedoc') throw new Error('form in This Browser');
  const sheetId = makeSheetId();
  const documentId = await createSpreadsheet(ownerId, {
    name: responsesSpreadsheetName(heading),
    sheet: { id: sheetId, title: RESPONSES_SHEET_NAME, layout: workbookSheetLayout() },
    place,
    where,
  });
  try {
    await connectFormToSheet(ownerId, documentId, { ...form, sheetId });
  } catch (error) {
    await apiDeleteDocument(ownerId, documentId).catch((e: unknown) =>
      console.warn('[forms] form.spreadsheet.unbinned', { reason: String(e) }),
    );
    throw error;
  }
  debugLog('[forms] form.spreadsheet.connected', {});
  return { documentId, sheetId };
}
