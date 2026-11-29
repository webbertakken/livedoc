// A spreadsheet template's one sheet (docs/specs/029-sheets/templates.md "What one makes"), as a create takes it:
// filled from its sheet template (light look, Banded, header frozen, its chart a chart object of the sheet), or
// blank for Blank Spreadsheet. Shared by New Document and the api's seeded create; it carries the engine.
import type { SheetCreateRequest } from '@livedoc/api-schema';
import {
  makeSheetId,
  spreadsheetSheetFromTemplate,
  WORKBOOK_FIRST_SHEET_NAME,
  workbookSheetLayout,
} from '@livedoc/sheets';
import { isSpreadsheetTemplateKind } from './spreadsheet-template-kinds';
import { sheetTemplateOfKind } from './spreadsheet-template-sheets';

/** The sheet `kind` makes on tab `tabId`, or null when `kind` is no spreadsheet template or its design is unreadable. */
export function spreadsheetTemplateSheet(
  kind: unknown,
  tabId: string,
  now: number,
): (SheetCreateRequest & { id: string; title: string }) | null {
  if (!isSpreadsheetTemplateKind(kind)) return null;
  const id = makeSheetId();
  const template = sheetTemplateOfKind(kind);
  if (!template)
    return { id, tabId, title: WORKBOOK_FIRST_SHEET_NAME, layout: workbookSheetLayout() };
  const made = spreadsheetSheetFromTemplate({ id, tabId, template, now });
  return made ? { id, tabId, title: made.title, layout: made.layout, cells: made.cells } : null;
}
