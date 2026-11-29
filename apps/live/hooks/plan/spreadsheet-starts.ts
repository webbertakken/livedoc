// Plan's starts make a spreadsheet (docs/specs/029-sheets/plan-links.md "Starts and tours"): what it is named. How the
// Plan document links it once made is the shared rule, `linkSpreadsheet` in `@livedoc/document`. Pure: the hook makes
// and commits.
import { spreadsheetNameFromTab, type Tab } from '@livedoc/document';
import { SHEET_TEMPLATES, type SheetTemplateId } from '@livedoc/sheets';
import { UNTITLED_SPREADSHEET } from '@/lib/spreadsheet/spreadsheet-name';

export const SPREADSHEET_LINK_LOST =
  'The spreadsheet was made, but this tab can’t show it. Find it in Spreadsheets.';

/** A new spreadsheet's name (`spreadsheetNameFromTab` in `@livedoc/document`): else a template's, else an untitled one's. */
export function startSpreadsheetName(tab: Tab | undefined, template?: SheetTemplateId): string {
  return spreadsheetNameFromTab(
    tab,
    SHEET_TEMPLATES.find((t) => t.id === template)?.name ?? UNTITLED_SPREADSHEET,
  );
}
