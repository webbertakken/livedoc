// A room asked whether D1 has everything its document holds (docs/specs/009-elements/images.md "Asking the rooms").
// It has once every version says what it holds and the outbox owes nothing: the room's schema step queues what it
// stored before it told, and a version that could not be read is queued again here.
import type { DocumentEnv } from '../types';

export async function holdsTold(env: DocumentEnv, documentId: string): Promise<boolean> {
  const db = env.DOCUMENT_DB;
  const owes = await db.prepare('SELECT 1 AS owes FROM outbox LIMIT 1').first<{ owes: number }>();
  if (owes) return false;
  const [images, tabs] = await db.batch<{ tab_id: string }>([
    db
      .prepare(
        `SELECT dt.tab_id FROM document_tabs dt WHERE dt.document_id = ?
            AND EXISTS (SELECT 1 FROM text_document_versions v WHERE v.tab_id = dt.tab_id AND v.holds IS NULL)`,
      )
      .bind(documentId),
    db
      .prepare(
        `SELECT dt.tab_id FROM document_tabs dt WHERE dt.document_id = ?
            AND EXISTS (SELECT 1 FROM pdf_versions v WHERE v.tab_id = dt.tab_id AND v.holds IS NULL)`,
      )
      .bind(documentId),
  ]);
  const unread = [
    ...(images!.results.length > 0 ? [{ kind: 'images', key: '' }] : []),
    ...tabs!.results.map((row) => ({ kind: 'tab', key: row.tab_id })),
  ];
  if (unread.length === 0) return true;
  await db.batch(
    unread.map(({ kind, key }) =>
      db
        .prepare('INSERT OR REPLACE INTO outbox (document_id, kind, key) VALUES (?, ?, ?)')
        .bind(documentId, kind, key),
    ),
  );
  console.info(`[holds] queued id=${documentId} units=${unread.length}`);
  return false;
}
