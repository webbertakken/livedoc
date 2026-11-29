// The Pages migration's way back inside a room (docs/specs/034-text-documents/migration.md "The way back"): each tab the
// run changed put back exactly as its copy kept it (name, body and place in the order), in one transaction that reads
// itself back before it commits. The copy goes with it, so a document is put back once. A room with no copy answers
// `none`. The text documents the run made are the worker's to send to the Trash.
import type { Tab } from '@livedoc/document';
import { tabWriteStatements } from '../db/tabs';
import type { DocumentDb } from '../document-room/document-db';
import {
  checkedRun,
  SheetMigrationCheckError as MigrationCheckError,
} from '../sheets-migration/sheet-migration-check';
import type { DocumentEnv } from '../types';

export type PagesMigrationRestore =
  | { readonly outcome: 'restored'; readonly tabs: number }
  | { readonly outcome: 'none' }
  | { readonly outcome: 'failed'; readonly reason: string };

/** A room's answer: its outcome and the room's own Durable Object id. */
export type PagesRoomRestore = PagesMigrationRestore & { readonly room: string };

type CopyRow = { tab_id: string; name: string; data: string; order_index: number };

export async function pagesMigrationRestore(input: {
  readonly env: DocumentEnv;
  readonly db: DocumentDb;
  readonly documentId: string;
  readonly now: number;
}): Promise<PagesMigrationRestore> {
  const { env, db, documentId, now } = input;
  const found = await env.DOCUMENT_DB.prepare(
    'SELECT tab_id, name, data, order_index FROM pages_migration_backup WHERE document_id = ? ORDER BY order_index',
  )
    .bind(documentId)
    .all<CopyRow>();
  const copy = found.results ?? [];
  if (copy.length === 0) return { outcome: 'none' };
  const writes: D1PreparedStatement[] = [
    ...copy.flatMap((t) =>
      tabWriteStatements(
        env,
        documentId,
        { ...(JSON.parse(t.data) as Omit<Tab, 'id' | 'name'>), id: t.tab_id, name: t.name } as Tab,
        t.order_index,
        { advance: true },
        now,
      ),
    ),
    env.DOCUMENT_DB.prepare('DELETE FROM pages_migration_backup WHERE document_id = ?').bind(
      documentId,
    ),
  ];
  const restored = checkedRun(() =>
    db.transaction((run) => {
      for (const statement of writes) run(statement);
      for (const t of copy) {
        const row = run(
          env.DOCUMENT_DB.prepare(
            `SELECT t.name, t.data, dt.order_index FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
              WHERE dt.document_id = ? AND t.id = ?`,
          ).bind(documentId, t.tab_id),
        ).results[0];
        const same =
          row?.name === t.name &&
          row.order_index === t.order_index &&
          JSON.stringify(JSON.parse(String(row.data))) === JSON.stringify(JSON.parse(t.data));
        if (!same) throw new MigrationCheckError('restore');
      }
    }),
  );
  if (!restored.ok) return { outcome: 'failed', reason: restored.reason };
  return { outcome: 'restored', tabs: copy.length };
}
