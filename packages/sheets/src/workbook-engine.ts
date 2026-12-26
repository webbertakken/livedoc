// A spreadsheet's engine (docs/specs/029-sheets/spreadsheet.md "The workbook shape"): its sheets with the workbook's
// settings, meaning, theme and named functions, as a file is written from and a version is drawn from.
import { Workbook } from './engine/workbook';
import type { Sheet } from './sheet';
import { SheetLimits } from './sheet-limits';
import type { WorkbookRecord } from './workbook-record';

/** The engine of the sheets, in tab order, under the workbook's record. */
export function workbookEngine(
  sheets: readonly Sheet[],
  record: WorkbookRecord,
  // The budget of a server's engine (SERVER_READS_MAX).
  readsInAll?: number,
): Workbook {
  const wb = new Workbook({
    sheets: [...sheets],
    ...(readsInAll === undefined ? {} : { readsInAll }),
    locale: record.settings.locale,
    timeZone: record.settings.timeZone,
    ...(record.meaning ? { meaning: record.meaning } : {}),
    limits: SheetLimits.spreadsheet,
    iteration: record.settings.iterate,
    ...(record.functions ? { functions: record.functions } : {}),
  });
  if (record.settings.theme) wb.setTheme(record.settings.theme);
  return wb;
}
