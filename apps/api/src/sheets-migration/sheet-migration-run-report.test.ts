import { describe, expect, it } from 'vitest';
import { formatRunReport, runReportOf, type RunRow } from './sheet-migration-run-report';

// docs/specs/029-sheets/migration.md "The run": the operator's read counts each document's outcome, names each one
// migrated with its room, and is whole only when every document ran and none failed.

const row = (over: Partial<RunRow> & { document_id: string }): RunRow => ({
  outcome: 'none',
  kind: null,
  sheets: 0,
  cells: 0,
  spreadsheet_id: null,
  error: null,
  room_id: null,
  ...over,
});

const ROWS: RunRow[] = [
  row({ document_id: 'a' }),
  row({
    document_id: 'b',
    outcome: 'migrated',
    kind: 'in-place',
    sheets: 2,
    cells: 40,
    room_id: 'r-b',
  }),
  row({
    document_id: 'c',
    outcome: 'migrated',
    kind: 'split',
    sheets: 1,
    cells: 9,
    room_id: 'r-c',
    spreadsheet_id: 's-c',
  }),
  row({ document_id: 'd', outcome: 'restored', kind: 'in-place' }),
];

describe('the run’s report', () => {
  it('counts each outcome and names each migrated document with its room', () => {
    const report = runReportOf(ROWS, 0);
    expect(report).toMatchObject({
      documents: 4,
      none: 1,
      inPlace: 1,
      split: 1,
      restored: 1,
      failed: [],
      notRun: 0,
      complete: true,
    });
    expect(formatRunReport(report).split('\n')).toEqual([
      'documents 4  none 1  in-place 1  split 1  failed 0  restored 1  not run yet 0',
      'migrated b kind=in-place sheets=2 cells=40 room=r-b',
      'migrated c kind=split sheets=1 cells=9 room=r-c spreadsheet=s-c',
    ]);
  });

  it('is not whole while a document is not run yet or one failed', () => {
    expect(runReportOf(ROWS, 3)).toMatchObject({ documents: 7, notRun: 3, complete: false });
    const failed = runReportOf(
      [...ROWS, row({ document_id: 'e', outcome: 'failed', error: 'busy' })],
      0,
    );
    expect(failed.complete).toBe(false);
    expect(formatRunReport(failed)).toContain('failed e busy');
    expect(runReportOf([row({ document_id: 'f', outcome: 'failed' })], 0).failed).toEqual([
      { documentId: 'f', error: 'unknown' },
    ]);
  });
});
