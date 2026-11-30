'use client';

// What a print reads of the spreadsheet beyond its open sheet (docs/specs/029-sheets/files-and-print.md "Print"): its
// name, for the PDF's title, its file name and the header's Workbook Title, and the sheet bar's order, which a
// Workbook print follows. The surface provides it; the open sheet's print reads it.
import { createContext, useContext } from 'react';

export type SpreadsheetPrintSource = {
  readonly name: string;
  /** The sheet bar's tabs, in order. */
  readonly tabOrder: readonly string[];
};

export const SpreadsheetPrintContext = createContext<SpreadsheetPrintSource>({
  name: '',
  tabOrder: [],
});

export function useSpreadsheetPrintSource(): SpreadsheetPrintSource {
  return useContext(SpreadsheetPrintContext);
}
