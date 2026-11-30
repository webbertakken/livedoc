// The Sheets migration's run sweep (docs/specs/029-sheets/migration.md "The run"): off unless the Worker variable
// `SHEETS_MIGRATION` is `run`. Then each minute it asks up to SHEET_RUN_BATCH rooms of documents not run yet (or whose
// try failed an hour ago), oldest first, one at a time, to migrate their document, and writes each outcome to D1's
// `sheet_migration_runs`. A document migrated, with nothing to move, or restored is never asked again. The links scoped
// to a tab a run removed go with it, as a removed tab's do. A split's first answer is its seed: the spreadsheet is made
// from it here (sheet-migration-split.ts), and its id written with the outcome.
import type { Env } from '../types';
import { deleteShareLinksForTab } from '../db/share';
import { documentRoom } from '../document-room/document-client';
import { runSheetSplit, type SplitDocument, type SplitRun } from './sheet-migration-split';

/** The switch's value that runs the migration. */
export const SHEETS_MIGRATION_RUN = 'run';
/** Documents one sweep runs (D526: a run writes whole documents, so fewer a minute than a count). */
export const SHEET_RUN_BATCH = 5;
/** A failed run is tried again at most once an hour. */
export const SHEET_RUN_RETRY_MS = 3_600_000;

export type SheetRunSweep = { found: number; migrated: number; failed: number };

type SweepEnv = Env;

function runStatement(
  env: SweepEnv,
  documentId: string,
  run: SplitRun,
  now: number,
): D1PreparedStatement {
  const c = run.outcome === 'migrated' ? run.counts : null;
  return env.DB.prepare(
    `INSERT INTO sheet_migration_runs
       (document_id, outcome, kind, tabs, sheets, cells, card_tables, charts, spreadsheet_id, ran_at, error, room_id)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?12, ?9, ?10, ?11)
     ON CONFLICT (document_id) DO UPDATE SET outcome = excluded.outcome, kind = excluded.kind, tabs = excluded.tabs,
       sheets = excluded.sheets, cells = excluded.cells, card_tables = excluded.card_tables, charts = excluded.charts,
       spreadsheet_id = excluded.spreadsheet_id, ran_at = excluded.ran_at, error = excluded.error,
       room_id = excluded.room_id`,
  ).bind(
    documentId,
    run.outcome,
    run.outcome === 'migrated' ? run.kind : null,
    c?.tabs ?? 0,
    c?.sheets ?? 0,
    c?.cells ?? 0,
    c?.cardTables ?? 0,
    c?.charts ?? 0,
    now,
    run.outcome === 'failed' ? run.reason : null,
    run.room ?? null,
    run.outcome === 'migrated' && run.kind === 'split' ? run.spreadsheetId : null,
  );
}

// Ask one room, and log what it answered.
async function runOne(env: SweepEnv, doc: SplitDocument, now: number): Promise<SplitRun> {
  const { id, name } = doc;
  try {
    const asked = await documentRoom(env, id).sheetMigrationRun(name);
    const run = asked.outcome === 'split' ? await runSheetSplit(env, doc, asked.seed, now) : asked;
    if (run.outcome === 'migrated') {
      const { tabs, sheets, cells } = run.counts;
      // Migrated only once the room's read-back held, and a split's spreadsheet read back its cells: said, as the proof.
      const copy = run.kind === 'split' ? ` spreadsheet=${run.spreadsheetId} copy=passed` : '';
      console.info(
        `[sheets-migrate] ${id} kind=${run.kind} tabs=${tabs} sheets=${sheets} cells=${cells} room=${run.room} checks=passed${copy}`,
      );
    } else if (run.outcome === 'none') console.info(`[sheets-migrate] none ${id}`);
    else console.error(`[sheets-migrate] failed ${id} ${run.reason}`);
    return run;
  } catch (error) {
    const reason = error instanceof Error ? error.name : typeof error;
    console.error(`[sheets-migrate] failed ${id} ${reason}`, error);
    return { outcome: 'failed', reason };
  }
}

export async function sweepSheetMigrationRun(env: SweepEnv, now: number): Promise<SheetRunSweep> {
  if (env.SHEETS_MIGRATION !== SHEETS_MIGRATION_RUN) return { found: 0, migrated: 0, failed: 0 };
  const due = await env.DB.prepare(
    `SELECT d.id, d.name, d.owner_id, d.team_id, d.folder_id FROM documents d LEFT JOIN sheet_migration_runs r ON r.document_id = d.id
      WHERE r.document_id IS NULL OR (r.outcome = 'failed' AND r.ran_at < ?1)
      ORDER BY r.document_id IS NOT NULL, d.created_at
      LIMIT ?2`,
  )
    .bind(now - SHEET_RUN_RETRY_MS, SHEET_RUN_BATCH)
    .all<{
      id: string;
      name: string;
      owner_id: string;
      team_id: string | null;
      folder_id: string | null;
    }>();
  const docs = due.results ?? [];
  if (docs.length === 0) return { found: 0, migrated: 0, failed: 0 };
  const result = { found: docs.length, migrated: 0, failed: 0 };
  // One at a time: each run writes a whole document, and each outcome lands before the next is asked.
  for (const row of docs) {
    const id = row.id;
    const run = await runOne(
      env,
      { id, name: row.name, ownerId: row.owner_id, teamId: row.team_id, folderId: row.folder_id },
      now,
    );
    if (run.outcome === 'migrated') {
      result.migrated++;
      for (const tabId of run.tabsRemoved) {
        const codes = await deleteShareLinksForTab(env, id, tabId);
        console.info(`[sheets-migrate] links.revoked ${id} tab=${tabId} count=${codes.length}`);
      }
    }
    if (run.outcome === 'failed') result.failed++;
    await runStatement(env, id, run, now).run();
  }
  console.log(
    `[sheets-migrate] run sweep found=${result.found} migrated=${result.migrated} failed=${result.failed}`,
  );
  return result;
}
