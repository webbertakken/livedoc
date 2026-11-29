// The Sheets migration's way back (docs/specs/029-sheets/migration.md "The way back", D530): before a run's
// transaction writes, the room keeps the document's rows the run changes as they were: every tab of the document (its
// body, kind and place in the order), every sheet's head (its tab, title and layout) and every sheet's row and column
// order. Cells are never changed by a run, so they need no copy. Each copy is one row, so none passes the room's row
// cap beyond what its source row already holds.
import type { DocumentEnv } from '../types';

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
