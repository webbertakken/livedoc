// A spreadsheet made from somewhere else, as its maker answers it, and how it is counted
// (docs/specs/029-sheets/spreadsheet.md "Telemetry"). Light, beside the maker that loads on demand.
import type { ImportedFormat } from '@livedoc/sheets/files';
import { track } from '@/lib/telemetry';

/** What a person is told when a spreadsheet could not be made. */
export const SPREADSHEET_MAKE_FAILED = 'The spreadsheet couldn’t be made. Try again.';

export type MadeSpreadsheet =
  | {
      ok: true;
      documentId: string;
      name: string;
      from: 'Blank' | 'Template' | 'Import';
      // A file's format, as File › Open counts it.
      imported?: ImportedFormat;
    }
  | { ok: false; message: string };

/** Counts a spreadsheet made: how it was made, and a file's format as File › Open does. */
export function trackSpreadsheetMade(made: Extract<MadeSpreadsheet, { ok: true }>): void {
  if (made.from === 'Blank') track('Spreadsheet', 'Created', 'Blank');
  else if (made.from === 'Template') track('Spreadsheet', 'Created', 'Template');
  else {
    track('Spreadsheet', 'Created', 'Import');
    if (made.imported === 'tsv') track('Spreadsheet', 'Imported', 'Tsv');
    else if (made.imported === 'csv') track('Spreadsheet', 'Imported', 'Csv');
  }
}
