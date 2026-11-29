// The Sheets migration's way back inside a room (docs/specs/029-sheets/migration.md "The way back"): the document put
// back from the copy its run kept (sheet-migration-backup.ts), in one transaction that reads itself back before it
// commits. The tabs it holds now that the copy does not go; each copied tab, sheet head and row and column order comes
// back; the formats the run moved into styles go back into their cells, and the styles and the workbook go. The copy
// goes with it, so a document is put back once (D539). Cells are never touched beyond their formats: one typed since
// stays.
import type { Tab } from '@livedoc/document';
import { sheetSettleStatements } from '../db/sheet-refs';
import { tabRowDeleteStatements, tabWriteStatements } from '../db/tabs';
import type { DocumentDb } from '../document-room/document-db';
import type { DocumentEnv } from '../types';
import { checkedRun, SheetMigrationCheckError } from './sheet-migration-check';
import type { Run } from './sheet-migration-reads';

/** A restore's outcome: put back (with the tabs that went), no copy held, or failed by name with nothing written. */
export type SheetMigrationRestore =
  | { readonly outcome: 'restored'; readonly tabsRemoved: readonly string[] }
  | { readonly outcome: 'none' }
  | { readonly outcome: 'failed'; readonly reason: string };

/** A room's answer: its outcome and the room's own Durable Object id. */
export type SheetRoomRestore = SheetMigrationRestore & { readonly room: string };

type CopiedTab = {
  readonly id: string;
  readonly name: string;
  readonly body: Omit<Tab, 'id' | 'name'>;
  readonly orderIndex: number;
  readonly addedAt: number;
  readonly folder: string | null;
};
type CopiedSheet = {
  readonly id: string;
  readonly tabId: string;
  readonly title: string;
  readonly layout: string;
  readonly unreferencedSince: number | null;
};
type CopiedAxis = {
  readonly sheetId: string;
  readonly axis: string;
  readonly chunk: number;
  readonly ids: string;
};
type Copy = {
  readonly tabs: readonly CopiedTab[];
  readonly sheets: readonly CopiedSheet[];
  readonly axes: readonly CopiedAxis[];
};

type CopyRow = { part: 'tab' | 'sheet' | 'axis'; key: string; data: string };

// The copy the run kept, its tabs in their order; null when the room holds none.
async function readCopy(env: DocumentEnv, documentId: string): Promise<Copy | null> {
  const found = await env.DOCUMENT_DB.prepare(
    'SELECT part, key, data FROM sheet_migration_backup WHERE document_id = ?',
  )
    .bind(documentId)
    .all<CopyRow>();
  const rows = found.results ?? [];
  if (rows.length === 0) return null;
  const tabs: CopiedTab[] = [];
  const sheets: CopiedSheet[] = [];
  const axes: CopiedAxis[] = [];
  for (const row of rows) {
    if (row.part === 'tab') {
      const t = JSON.parse(row.data) as {
        name: string;
        data: string;
        order_index: number;
        added_at: number;
        folder: string | null;
      };
      tabs.push({
        id: row.key,
        name: t.name,
        body: JSON.parse(t.data) as Omit<Tab, 'id' | 'name'>,
        orderIndex: t.order_index,
        addedAt: t.added_at,
        folder: t.folder,
      });
    } else if (row.part === 'sheet') {
      const s = JSON.parse(row.data) as {
        tab_id: string;
        title: string;
        layout: string;
        unreferenced_since: number | null;
      };
      sheets.push({
        id: row.key,
        tabId: s.tab_id,
        title: s.title,
        layout: s.layout,
        unreferencedSince: s.unreferenced_since,
      });
    } else {
      // The key is `<sheet>:<axis>:<chunk>`: read from the right, whatever the sheet's id holds.
      const chunkAt = row.key.lastIndexOf(':');
      const axisAt = row.key.lastIndexOf(':', chunkAt - 1);
      axes.push({
        sheetId: row.key.slice(0, axisAt),
        axis: row.key.slice(axisAt + 1, chunkAt),
        chunk: Number(row.key.slice(chunkAt + 1)),
        ids: row.data,
      });
    }
  }
  tabs.sort((a, b) => a.orderIndex - b.orderIndex);
  return { tabs, sheets, axes };
}

function restoreStatements(
  env: DocumentEnv,
  documentId: string,
  copy: Copy,
  removed: readonly string[],
  now: number,
): D1PreparedStatement[] {
  const db = env.DOCUMENT_DB;
  const copied = new Set(copy.sheets.map((s) => s.id));
  return [
    ...removed.flatMap((tabId) => tabRowDeleteStatements(env, documentId, tabId)),
    ...copy.tabs.flatMap((t) => [
      ...tabWriteStatements(
        env,
        documentId,
        { ...t.body, id: t.id, name: t.name },
        t.orderIndex,
        { advance: true },
        now,
      ),
      db
        .prepare(
          'UPDATE document_tabs SET folder = ?, added_at = ? WHERE document_id = ? AND tab_id = ?',
        )
        .bind(t.folder, t.addedAt, documentId, t.id),
    ]),
    ...copy.sheets.map((s) =>
      db
        .prepare(
          `UPDATE sheets SET tab_id = ?, title = ?, layout = ?, unreferenced_since = ?, rev = rev + 1, updated_at = ?
            WHERE document_id = ? AND id = ?`,
        )
        .bind(s.tabId, s.title, s.layout, s.unreferencedSince, now, documentId, s.id),
    ),
    ...[...copied].map((sheetId) =>
      db
        .prepare('DELETE FROM sheet_axes WHERE document_id = ? AND sheet_id = ?')
        .bind(documentId, sheetId),
    ),
    ...copy.axes.map((a) =>
      db
        .prepare(
          'INSERT INTO sheet_axes (document_id, sheet_id, axis, chunk, ids) VALUES (?, ?, ?, ?, ?)',
        )
        .bind(documentId, a.sheetId, a.axis, a.chunk, a.ids),
    ),
    // A Plan Sheet keeps each cell's format in the cell: out of the styles, which go with the workbook.
    db
      .prepare(
        `UPDATE sheet_cells SET format = COALESCE(format, (SELECT s.keys FROM sheet_styles s
                                     WHERE s.document_id = ?1 AND s.id = sheet_cells.style_id)),
                style_id = NULL
          WHERE document_id = ?1 AND style_id IS NOT NULL`,
      )
      .bind(documentId),
    db.prepare('DELETE FROM sheet_styles WHERE document_id = ?').bind(documentId),
    db.prepare('DELETE FROM workbook WHERE document_id = ?').bind(documentId),
    ...sheetSettleStatements(env, documentId, now),
    db.prepare('DELETE FROM sheet_migration_backup WHERE document_id = ?').bind(documentId),
  ];
}

// What the document reads back as once written: no workbook, and exactly the copy's tabs in its order.
function restoreProblem(env: DocumentEnv, run: Run, documentId: string, copy: Copy): string | null {
  const workbooks = run(
    env.DOCUMENT_DB.prepare('SELECT COUNT(*) AS n FROM workbook WHERE document_id = ?').bind(
      documentId,
    ),
  ).results[0];
  if (workbooks?.n !== 0) return 'workbook';
  const tabs = run(
    env.DOCUMENT_DB.prepare(
      'SELECT tab_id FROM document_tabs WHERE document_id = ? ORDER BY order_index',
    ).bind(documentId),
  ).results.map((r) => r.tab_id);
  if (tabs.join('\n') !== copy.tabs.map((t) => t.id).join('\n')) return 'tabs';
  return null;
}

export type SheetMigrationRestoreInput = {
  readonly env: DocumentEnv;
  readonly db: DocumentDb;
  readonly documentId: string;
  readonly now: number;
};

/** Put the room's migrated document back from its copy (migration.md "The way back"); a failure writes nothing. */
export async function sheetMigrationRestore(
  input: SheetMigrationRestoreInput,
): Promise<SheetMigrationRestore> {
  const { env, db, documentId, now } = input;
  const copy = await readCopy(env, documentId);
  if (!copy) return { outcome: 'none' };
  const held = await env.DOCUMENT_DB.prepare('SELECT id FROM sheets WHERE document_id = ?')
    .bind(documentId)
    .all<{ id: string }>();
  const sheetIds = new Set((held.results ?? []).map((r) => r.id));
  if (copy.sheets.some((s) => !sheetIds.has(s.id)))
    return { outcome: 'failed', reason: 'check=sheets' };
  const current = await env.DOCUMENT_DB.prepare(
    'SELECT tab_id FROM document_tabs WHERE document_id = ?',
  )
    .bind(documentId)
    .all<{ tab_id: string }>();
  const copiedTabs = new Set(copy.tabs.map((t) => t.id));
  const removed = (current.results ?? []).map((r) => r.tab_id).filter((id) => !copiedTabs.has(id));
  const writes = restoreStatements(env, documentId, copy, removed, now);
  const landed = checkedRun(() =>
    db.transaction((run) => {
      for (const statement of writes) run(statement);
      const problem = restoreProblem(env, run, documentId, copy);
      if (problem) throw new SheetMigrationCheckError(problem);
    }),
  );
  if (!landed.ok) return { outcome: 'failed', reason: landed.reason };
  return { outcome: 'restored', tabsRemoved: removed };
}
