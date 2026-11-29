// The Sheets migration's way back, its sweep (docs/specs/029-sheets/migration.md "The way back"): off unless the
// Worker variable `SHEETS_MIGRATION` is `restore`. Then each minute it asks up to SHEET_RUN_BATCH rooms of documents
// recorded migrated in the last SHEET_MIGRATION_BACKUP_MS, not restored and not tried in the last hour, oldest run
// first, one at a time, to put their document back (sheet-migration-restore.ts). The links scoped to a tab that went
// are revoked, as a run's removed tabs' are, and a split's spreadsheet goes to the Trash (D531). A room holding no copy
// has put its document back already (D539): recorded restored too.
import { trashDocument } from '../db';
import { deleteShareLinksForTab } from '../db/share';
import { documentRoom } from '../document-room/document-client';
import type { Env } from '../types';
import { SHEET_MIGRATION_BACKUP_MS } from './sheet-migration-backup';
import type { SheetMigrationRestore } from './sheet-migration-restore';
import { SHEET_RUN_BATCH } from './sheet-migration-run-sweep';

/** The switch's value that puts migrated documents back. */
export const SHEETS_MIGRATION_RESTORE = 'restore';
/** A failed restore is tried again at most once an hour. */
export const SHEET_RESTORE_RETRY_MS = 3_600_000;

export type SheetRestoreSweep = { found: number; restored: number; failed: number };

type Migrated = { id: string; spreadsheetId: string | null };

// Put one document back: its room first, then the links of the tabs that went and a split's spreadsheet. A throw is
// its failure by name; one after the room answered is tried again, when the room, holding no copy, answers none.
async function restoreOne(env: Env, doc: Migrated, now: number): Promise<SheetMigrationRestore> {
  try {
    const restored = await documentRoom(env, doc.id).sheetMigrationRestore();
    if (restored.outcome === 'failed') return restored;
    for (const tabId of restored.outcome === 'restored' ? restored.tabsRemoved : []) {
      const codes = await deleteShareLinksForTab(env, doc.id, tabId);
      console.info(`[sheets-migrate] links.revoked ${doc.id} tab=${tabId} count=${codes.length}`);
    }
    if (doc.spreadsheetId) await trashDocument(env, doc.spreadsheetId, now);
    return restored;
  } catch (error) {
    console.error(`[sheets-migrate] restore threw ${doc.id}`, error);
    return { outcome: 'failed', reason: error instanceof Error ? error.name : typeof error };
  }
}

export async function sweepSheetMigrationRestore(
  env: Env,
  now: number,
): Promise<SheetRestoreSweep> {
  if (env.SHEETS_MIGRATION !== SHEETS_MIGRATION_RESTORE)
    return { found: 0, restored: 0, failed: 0 };
  const due = await env.DB.prepare(
    `SELECT document_id, spreadsheet_id FROM sheet_migration_runs
      WHERE outcome = 'migrated' AND ran_at > ?1 AND (restore_tried_at IS NULL OR restore_tried_at < ?2)
      ORDER BY ran_at
      LIMIT ?3`,
  )
    .bind(now - SHEET_MIGRATION_BACKUP_MS, now - SHEET_RESTORE_RETRY_MS, SHEET_RUN_BATCH)
    .all<{ document_id: string; spreadsheet_id: string | null }>();
  const docs: Migrated[] = (due.results ?? []).map((r) => ({
    id: r.document_id,
    spreadsheetId: r.spreadsheet_id,
  }));
  const result = { found: docs.length, restored: 0, failed: 0 };
  if (docs.length === 0) return result;
  // One at a time: each restore writes a whole document, and each outcome lands before the next is asked.
  for (const doc of docs) {
    const restored = await restoreOne(env, doc, now);
    if (restored.outcome === 'failed') {
      result.failed++;
      console.error(`[sheets-migrate] restore.failed ${doc.id} ${restored.reason}`);
      await env.DB.prepare(
        'UPDATE sheet_migration_runs SET restore_error = ?, restore_tried_at = ? WHERE document_id = ?',
      )
        .bind(restored.reason, now, doc.id)
        .run();
      continue;
    }
    await env.DB.prepare(
      `UPDATE sheet_migration_runs SET outcome = 'restored', restore_error = NULL, restore_tried_at = ?
        WHERE document_id = ?`,
    )
      .bind(now, doc.id)
      .run();
    result.restored++;
    console.info(
      `[sheets-migrate] restored ${doc.id}${restored.outcome === 'none' ? ' copy=none' : ''}`,
    );
  }
  console.info(
    `[sheets-migrate] restore sweep found=${result.found} restored=${result.restored} failed=${result.failed}`,
  );
  return result;
}
