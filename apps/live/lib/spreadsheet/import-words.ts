// File › Import's words (docs/specs/029-sheets/files-and-print.md "Import"): its locations and separators as the
// dialog lists them, what it says while it runs and when it is refused, and which custom separator it takes (D590).
import type { ImportLocation } from '@livedoc/sheets/files';

export const IMPORT_LOCATION_LABELS: readonly (readonly [ImportLocation, string])[] = [
  ['newSpreadsheet', 'Create New Spreadsheet'],
  ['insertSheets', 'Insert New Sheet(s)'],
  ['replaceSpreadsheet', 'Replace Spreadsheet'],
  ['replaceSheet', 'Replace Current Sheet'],
  ['appendRows', 'Append to Current Sheet'],
  ['atSelectedCell', 'Replace Data at Selected Cell'],
];

/** Telemetry's name for each location (`Spreadsheet · Imported · <Location>`). */
export const IMPORT_LOCATION_TELEMETRY = {
  newSpreadsheet: 'NewSpreadsheet',
  insertSheets: 'InsertSheets',
  replaceSpreadsheet: 'ReplaceSpreadsheet',
  replaceSheet: 'ReplaceSheet',
  appendRows: 'AppendRows',
  atSelectedCell: 'AtSelectedCell',
} as const satisfies Record<ImportLocation, string>;

export type SeparatorChoice = 'detect' | 'tab' | 'comma' | 'custom';

export const SEPARATOR_LABELS: readonly (readonly [SeparatorChoice, string])[] = [
  ['detect', 'Detect automatically'],
  ['tab', 'Tab'],
  ['comma', 'Comma'],
  ['custom', 'Custom'],
];

export const IMPORT_FORMATS_LINE = '.xlsx, .xlsm, .ods, .fods, .csv, .tsv or .txt';

/** A custom separator: one character, never a quote or a line break, which a field's text holds (D590). */
export function customSeparatorOk(text: string): boolean {
  return [...text].length === 1 && !/["\r\n]/.test(text);
}

/** What the dialog says while a file is read and sent (files-and-print.md "Import"). */
export function importingNotice(name: string, share: number): string {
  return `Importing “${name}”… ${Math.floor(Math.min(1, Math.max(0, share)) * 100)}%`;
}

export const IMPORT_FAILED = 'The file could not be imported. Try again.';
export const IMPORT_NO_ROOM = 'This spreadsheet holds 200 sheets: delete one, then import again.';
