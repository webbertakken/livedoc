// The operator's read of the Sheets migration's run (docs/specs/029-sheets/migration.md "The run"): every document's
// outcome from D1, counted by what it became, each migrated document named with its room (and a split's
// spreadsheet), the failures named and the documents not run yet counted. Pure, so the script that runs it through
// wrangler only fetches and prints.

/** The two reads, both SELECT only: each document's outcome, and the documents with none yet. */
export const RUN_REPORT_QUERIES = [
  `SELECT document_id, outcome, kind, sheets, cells, spreadsheet_id, error, room_id
     FROM sheet_migration_runs ORDER BY document_id`,
  `SELECT COUNT(*) AS n FROM documents d
     LEFT JOIN sheet_migration_runs r ON r.document_id = d.id WHERE r.document_id IS NULL`,
] as const;

export type RunRow = {
  document_id: string;
  outcome: 'none' | 'migrated' | 'failed' | 'restored';
  kind: 'in-place' | 'split' | null;
  sheets: number;
  cells: number;
  spreadsheet_id: string | null;
  error: string | null;
  room_id: string | null;
};

export type MigratedDocument = {
  documentId: string;
  kind: 'in-place' | 'split';
  sheets: number;
  cells: number;
  roomId: string | null;
  spreadsheetId: string | null;
};

export type RunReport = {
  /** Every document with an outcome or none yet. */
  documents: number;
  none: number;
  inPlace: number;
  split: number;
  restored: number;
  migrated: MigratedDocument[];
  failed: { documentId: string; error: string }[];
  notRun: number;
  /** Every document run, none failed: the run is whole. */
  complete: boolean;
};

export function runReportOf(rows: readonly RunRow[], notRun: number): RunReport {
  const migrated: MigratedDocument[] = [];
  const failed: RunReport['failed'] = [];
  let none = 0;
  let restored = 0;
  for (const r of rows) {
    if (r.outcome === 'none') none++;
    else if (r.outcome === 'restored') restored++;
    else if (r.outcome === 'failed')
      failed.push({ documentId: r.document_id, error: r.error ?? 'unknown' });
    else
      migrated.push({
        documentId: r.document_id,
        kind: r.kind ?? 'in-place',
        sheets: r.sheets,
        cells: r.cells,
        roomId: r.room_id,
        spreadsheetId: r.spreadsheet_id,
      });
  }
  return {
    documents: rows.length + notRun,
    none,
    inPlace: migrated.filter((m) => m.kind === 'in-place').length,
    split: migrated.filter((m) => m.kind === 'split').length,
    restored,
    migrated,
    failed,
    notRun,
    complete: failed.length === 0 && notRun === 0,
  };
}

/** The report as the script prints it: the counts, each migrated document, each failure, what is left to run. */
export function formatRunReport(report: RunReport): string {
  const lines = [
    `documents ${report.documents}  none ${report.none}  in-place ${report.inPlace}  split ${report.split}  ` +
      `failed ${report.failed.length}  restored ${report.restored}  not run yet ${report.notRun}`,
  ];
  for (const m of report.migrated)
    lines.push(
      `migrated ${m.documentId} kind=${m.kind} sheets=${m.sheets} cells=${m.cells} room=${m.roomId ?? '-'}` +
        (m.spreadsheetId ? ` spreadsheet=${m.spreadsheetId}` : ''),
    );
  for (const f of report.failed) lines.push(`failed ${f.documentId} ${f.error}`);
  return lines.join('\n');
}
