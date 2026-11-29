// A spreadsheet template's new document (docs/specs/029-sheets/templates.md "What one makes"): one sheet tab, named
// and filled as its sheet template, its chart a chart object of that sheet, and the workbook row. Loaded on demand:
// the template is built by the engine.
import { makeSheetId, spreadsheetSheetFromTemplate } from '@livedoc/sheets';
import type { TemplateKind } from '@livedoc/templates';
import type { NewDocumentContent } from '@/lib/new-document-content';
import { newSheetTab, workbookMadeHere } from './spreadsheet-document';
import { sheetTemplateOfKind } from './spreadsheet-template-kind';

/** The new document of `kind`'s spreadsheet, or null when `kind` is not a spreadsheet template or its design is unreadable. */
export function spreadsheetTemplateContent(
  tabId: string,
  kind: TemplateKind,
  now = Date.now(),
): NewDocumentContent | null {
  const template = sheetTemplateOfKind(kind);
  if (!template) return null;
  const id = makeSheetId();
  const made = spreadsheetSheetFromTemplate({ id, tabId, template, now });
  if (!made) return null;
  return {
    tabs: null,
    tab: newSheetTab(tabId, made.title),
    itemTypes: null,
    seedItems: [],
    sheets: [{ id, tabId, title: made.title, layout: made.layout, cells: made.cells }],
    workbook: workbookMadeHere(),
  };
}
