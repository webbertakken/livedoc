'use client';

// A `.csv` (or `.tsv`) file dropped on the canvas on a Plan tab makes a spreadsheet of it, as File › Open opens one,
// linked from the tab (docs/specs/029-sheets/plan-links.md "Starts and tours"); any other file, or any file in another
// mode, goes on to the canvas's own file drop.

export function isSheetCsvFile(file: Pick<File, 'name' | 'type'>): boolean {
  return (
    /\.(csv|tsv)$/i.test(file.name) ||
    file.type === 'text/csv' ||
    file.type === 'text/tab-separated-values'
  );
}

export function useSheetCsvDrop({
  planMode,
  blocked,
  makeSpreadsheet,
  dropOther,
}: {
  planMode: boolean;
  blocked: boolean;
  // Makes the spreadsheet of the file and links it (usePlanSpreadsheetStarts), saying itself when it cannot.
  makeSpreadsheet: (file: File) => void;
  dropOther: (file: File, at: { x: number; y: number }) => void;
}): (file: File, at: { x: number; y: number }) => void {
  return (file, at) => {
    if (!planMode || !isSheetCsvFile(file)) return dropOther(file, at);
    if (blocked) return;
    makeSpreadsheet(file);
  };
}
