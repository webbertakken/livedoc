// The Sheets migration's way back (docs/specs/029-sheets/migration.md "The way back", D530): before a run's
// transaction writes, the room keeps the document's rows the run changes as they were: every tab of the document (its
// body, kind and place in the order), every sheet's head (its tab, title and layout) and every sheet's row and column
// order. Cells are never changed by a run, so they need no copy. Each copy is one row, so none passes the room's row
// cap beyond what its source row already holds.
import { DAY_MS } from '@livedoc/items';
import type { DocumentEnv } from '../types';

/**
 * How long a run's copy is kept (D530): the way back's window, and its expiry in the room's upkeep. Safe from 7 to 60
 * days, never below the sheets' own SHEET_UNREFERENCED_DAYS, or a split's sheets expire before their copy.
 */
export const SHEET_MIGRATION_BACKUP_MS = 30 * DAY_MS;

// The room's schema step: the copies, by document, part and key. No foreign key: a copy outlives the rows it copied.
export const SHEET_MIGRATION_BACKUP_STEP = `
CREATE TABLE IF NOT EXISTS sheet_migration_backup (
  document_id TEXT    NOT NULL,
  part        TEXT    NOT NULL CHECK (part IN ('tab', 'sheet', 'axis')),
  key         TEXT    NOT NULL,
  data        TEXT    NOT NULL,
  ran_at      INTEGER NOT NULL,
  PRIMARY KEY (document_id, part, key)
);
`;

/** The statements that keep the document's tabs, sheet heads and orders as they are, replacing any older copy. */
export function backupStatements(
  env: DocumentEnv,
  documentId: string,
  now: number,
): D1PreparedStatement[] {
  const db = env.DOCUMENT_DB;
  return [
    db.prepare('DELETE FROM sheet_migration_backup WHERE document_id = ?1').bind(documentId),
    db
      .prepare(
        `INSERT INTO sheet_migration_backup (document_id, part, key, data, ran_at)
         SELECT ?1, 'tab', t.id, json_object('name', t.name, 'data', t.data, 'kind', t.kind,
                  'drawing_of', t.drawing_of, 'order_index', dt.order_index, 'added_at', dt.added_at,
                  'folder', dt.folder), ?2
           FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
          WHERE dt.document_id = ?1`,
      )
      .bind(documentId, now),
    db
      .prepare(
        `INSERT INTO sheet_migration_backup (document_id, part, key, data, ran_at)
         SELECT ?1, 'sheet', id, json_object('tab_id', tab_id, 'title', title, 'layout', layout,
                  'unreferenced_since', unreferenced_since), ?2
           FROM sheets WHERE document_id = ?1`,
      )
      .bind(documentId, now),
    db
      .prepare(
        `INSERT INTO sheet_migration_backup (document_id, part, key, data, ran_at)
         SELECT ?1, 'axis', sheet_id || ':' || axis || ':' || chunk, ids, ?2
           FROM sheet_axes WHERE document_id = ?1`,
      )
      .bind(documentId, now),
  ];
}

/** The room's upkeep: copies past SHEET_MIGRATION_BACKUP_MS go, each logged; when the oldest left is kept since. */
export async function expireSheetMigrationBackups(
  env: DocumentEnv,
  now: number,
): Promise<{ expired: readonly string[]; oldest: number | null }> {
  const db = env.DOCUMENT_DB;
  const gone = await db
    .prepare(`DELETE FROM sheet_migration_backup WHERE ran_at < ? RETURNING document_id`)
    .bind(now - SHEET_MIGRATION_BACKUP_MS)
    .all<{ document_id: string }>();
  const expired = [...new Set((gone.results ?? []).map((r) => r.document_id))];
  for (const documentId of expired) console.info(`[sheets-migrate] backup.expired ${documentId}`);
  const left = await db
    .prepare('SELECT MIN(ran_at) AS oldest FROM sheet_migration_backup')
    .first<{ oldest: number | null }>();
  return { expired, oldest: left?.oldest ?? null };
}
