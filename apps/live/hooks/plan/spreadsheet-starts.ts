// Plan's starts make a spreadsheet (docs/specs/029-sheets/plan-links.md "Starts and tours"): what it is named. How the
// Plan document links it once made is the shared rule, `linkSpreadsheet` in `@livedoc/document`. Pure: the hook makes
// and commits.
import { isDefaultTabName, type Tab } from '@livedoc/document';
import { SHEET_TEMPLATES, type SheetTemplateId } from '@livedoc/sheets';
import { UNTITLED_SPREADSHEET } from '@/lib/spreadsheet/spreadsheet-name';

export const SPREADSHEET_LINK_LOST =
  'The spreadsheet was made, but this tab can’t show it. Find it in Spreadsheets.';

/**
 * A new spreadsheet's name: a template's name, or the tab's own name when someone gave it one (a Dashboard's name
 * names the dashboard, not what goes in a slot), else an untitled one's. A file names its own.
 */
export function spreadsheetNameFor(tab: Tab | undefined, template?: SheetTemplateId): string {
  const own = tab && !isDefaultTabName(tab.name) && tab.kind !== 'dashboard' ? tab.name.trim() : '';
  if (own) return own;
  return SHEET_TEMPLATES.find((t) => t.id === template)?.name ?? UNTITLED_SPREADSHEET;
}
