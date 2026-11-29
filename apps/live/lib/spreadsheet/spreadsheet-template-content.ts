// A spreadsheet template's new document (docs/specs/029-sheets/templates.md "What one makes"): one sheet tab, named
// and filled as its sheet template, its chart a chart object of that sheet, and the workbook row. Loaded on demand:
// the template is built by the engine.
import type { TemplateKind } from '@livedoc/templates';
import { spreadsheetTemplateSheet } from '@livedoc/templates/spreadsheet-template-seed';
import type { NewDocumentContent } from '@/lib/new-document-content';
import { newSheetTab, workbookMadeHere } from './spreadsheet-document';

/**
 * The new document of `kind`'s spreadsheet, or null when `kind` is no designed spreadsheet template (Blank
 * Spreadsheet is the blank's) or its design is unreadable.
 */
export function spreadsheetTemplateContent(
  tabId: string,
  kind: TemplateKind,
  now = Date.now(),
): NewDocumentContent | null {
  if (kind === 'blank-spreadsheet') return null;
  const sheet = spreadsheetTemplateSheet(kind, tabId, now);
  if (!sheet) return null;
  return {
    tabs: null,
    tab: newSheetTab(tabId, sheet.title),
    itemTypes: null,
    seedItems: [],
    sheets: [sheet],
    workbook: workbookMadeHere(),
  };
}
