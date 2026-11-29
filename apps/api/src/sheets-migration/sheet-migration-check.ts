// A check of a Sheets migration run that failed (docs/specs/029-sheets/migration.md "Its checks"): thrown inside the
// room's transaction, which rolls back, and answered as the document's failure by the check's name.

/** A check of the run that failed: the transaction rolled back, the document failed by its name. */
export class SheetMigrationCheckError extends Error {
  readonly check: string;
  constructor(check: string) {
    super(`check=${check}`);
    this.name = 'SheetMigrationCheckError';
    this.check = check;
  }
}

/** The body run in the transaction, its failed check answered by name; any other throw passes on. */
export function checkedRun(
  body: () => void,
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  try {
    body();
    return { ok: true };
  } catch (error) {
    if (error instanceof SheetMigrationCheckError) return { ok: false, reason: error.message };
    throw error;
  }
}
