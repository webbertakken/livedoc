import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// docs/specs/029-sheets/sheet-store.md "History", "Who and when" (D544): the triggers record every writer, but only a
// writer that stamps its batch is named. This census fails the moment a sheet store write appears somewhere new, so
// its author stamps it (sheet-history/stamp.ts) or says here why it names no one.

const API_SRC = fileURLToPath(new URL('../', import.meta.url).href);
const WRITES =
  /\b(?:cellWriteStatements|headWriteStatement|insertSheetStatements|copySheetStatements|axisWriteStatements|saveWorkbookSettings|saveWorkbookFunctions|versionRestoreStatements)\(/;

const STAMPED = [
  'routes/sheet-write-route.ts',
  'routes/sheet-routes.ts',
  'routes/workbook-sheet-routes.ts',
  'routes/workbook-version-restore.ts',
  'sheet-changesets/store.ts',
  'db/workbook.ts',
];
const EXEMPT: Record<string, string> = {
  // The builders themselves.
  'db/sheets.ts': 'defines the statements',
  'db/sheet-axes.ts': 'defines the statements',
  // A spreadsheet the migration makes starts with no history: it pauses recording and empties it.
  'sheets-migration/sheet-migration-run.ts': 'no one: the migration',
  // Its callers stamp: they pass the writer.
  'routes/workbook-functions-route.ts': 'calls db/workbook.ts with the writer',
  'routes/workbook-settings-route.ts': 'calls db/workbook.ts with the writer',
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) && !name.startsWith('test-')
      ? [path]
      : [];
  });
}

describe('writers of the sheet store', () => {
  it('each stamp the history, or are known not to name anyone', () => {
    const found = sourceFiles(API_SRC)
      .filter((f) => !f.includes('sheet-history'))
      .filter((f) => WRITES.test(readFileSync(f, 'utf8')))
      .map((f) => relative(API_SRC, f))
      .sort();
    expect(found).toEqual([...STAMPED, ...Object.keys(EXEMPT)].sort());
    for (const f of STAMPED)
      expect(readFileSync(join(API_SRC, f), 'utf8'), f).toMatch(/historyStamp\(|stampedBatch\(/);
  });
});
