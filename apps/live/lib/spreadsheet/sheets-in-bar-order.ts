// A workbook's sheets not hidden, in the sheet bar's order (docs/specs/029-sheets/files-and-print.md "Print",
// "Download"): what a Workbook print and a Web Page download cover. A sheet the bar does not list comes last. Pure.
import type { Sheet, Workbook } from '@livedoc/sheets';

export function sheetsInBarOrder(wb: Workbook, tabOrder: readonly string[]): Sheet[] {
  const at = (sheet: Sheet) => {
    const index = tabOrder.indexOf(sheet.tabId);
    return index < 0 ? tabOrder.length : index;
  };
  return wb
    .sheetList()
    .filter((sheet) => !sheet.layout.hidden)
    .sort((a, b) => at(a) - at(b));
}
