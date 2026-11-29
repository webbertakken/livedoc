// The Pages migration's way back (docs/specs/034-text-documents/migration.md "The way back", "Articles": a snapshot
// kept 90 days): before a run's transaction writes, the room keeps each tab the run changes as it was (its name, its
// body as stored and its place in the order), one row a tab, so none passes the room's row cap beyond what its source
// row already holds.
import { DAY_MS } from '@livedoc/items';
import type { DocumentEnv } from '../types';

/** How long a run's copy is kept (migration.md "Articles", "A way back"): the way back's window. */
export const PAGES_MIGRATION_BACKUP_MS = 90 * DAY_MS;

// The room's schema step: the copies, by document and tab. No foreign key: a copy outlives the rows it copied.
export const PAGES_MIGRATION_BACKUP_STEP = `
CREATE TABLE IF NOT EXISTS pages_migration_backup (
  document_id TEXT    NOT NULL,
  tab_id      TEXT    NOT NULL,
  name        TEXT    NOT NULL,
  data        TEXT    NOT NULL,
  order_index INTEGER NOT NULL,
  ran_at      INTEGER NOT NULL,
  PRIMARY KEY (document_id, tab_id)
);
`;

/** The statements that keep `tabIds` as they are stored now, replacing any older copy of the document. */
export function pagesBackupStatements(
  env: DocumentEnv,
  documentId: string,
  tabIds: readonly string[],
  now: number,
): D1PreparedStatement[] {
  const db = env.DOCUMENT_DB;
  return [
    db.prepare('DELETE FROM pages_migration_backup WHERE document_id = ?').bind(documentId),
    ...tabIds.map((tabId) =>
      db
        .prepare(
          `INSERT INTO pages_migration_backup (document_id, tab_id, name, data, order_index, ran_at)
           SELECT ?1, t.id, t.name, t.data, dt.order_index, ?3
             FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
            WHERE dt.document_id = ?1 AND t.id = ?2`,
        )
        .bind(documentId, tabId, now),
    ),
  ];
}

/** The room's upkeep: copies past PAGES_MIGRATION_BACKUP_MS go, each logged; when the oldest left is kept since. */
export async function expirePagesMigrationBackups(
  env: DocumentEnv,
  now: number,
): Promise<{ expired: readonly string[]; oldest: number | null }> {
  const db = env.DOCUMENT_DB;
  const gone = await db
    .prepare('DELETE FROM pages_migration_backup WHERE ran_at < ? RETURNING document_id')
    .bind(now - PAGES_MIGRATION_BACKUP_MS)
    .all<{ document_id: string }>();
  const expired = [...new Set((gone.results ?? []).map((r) => r.document_id))];
  for (const documentId of expired) console.info(`[migrate-pages] backup.expired ${documentId}`);
  const left = await db
    .prepare('SELECT MIN(ran_at) AS oldest FROM pages_migration_backup')
    .first<{ oldest: number | null }>();
  return { expired, oldest: left?.oldest ?? null };
}
