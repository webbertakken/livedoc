// A version put back (docs/specs/029-sheets/sheet-store.md "Restoring a version"): the statements of the restorer's
// write, which read the log inside the transaction that stores them, so a write stored before the restore is put back
// over and one stored after it stays on top. Each thing changed since the mark goes back to the log's earliest record
// after it, as read.ts reads a version: a cell's first record, a sheet's title and layout, an order chunk and the
// workbook's settings from the smallest window at or after the mark. Only the sheets named (`sheets`, a JSON array of
// ids: the version's sheets still stored) are written; the triggers record the restore as any write.
import type { SheetPerson } from '@livedoc/sheets';
import { cellFormatSql } from '../db/sheet-styles';
import type { DocumentEnv } from '../types';

// The record a window table holds for the state at the mark: its smallest window at or after it.
const atMark = (table: string, alias: string, match: string) =>
  `${alias}.window = (SELECT min(x.window) FROM ${table} x
     WHERE x.document_id = ${alias}.document_id AND ${match} AND x.window >= :mark)`;

// A cell's earliest record after the mark: the cell as it was at it.
const FIRST_CELL_RECORD = `c.document_id = :doc AND c.seq > :mark
  AND c.sheet_id IN (SELECT value FROM json_each(:sheets))
  AND c.seq = (SELECT min(x.seq) FROM sheet_history_cells x
                WHERE x.document_id = c.document_id AND x.sheet_id = c.sheet_id AND x.row_id = c.row_id
                  AND x.col_id = c.col_id AND x.seq > :mark)`;

const SHEET_RECORD = `h.document_id = :doc AND h.existed = 1 AND h.sheet_id = s.id
  AND ${atMark('sheet_history_sheets', 'h', 'x.sheet_id = h.sheet_id')}`;

const AXIS_RECORD = `a.document_id = :doc AND a.sheet_id IN (SELECT value FROM json_each(:sheets))
  AND ${atMark('sheet_history_axes', 'a', 'x.sheet_id = a.sheet_id AND x.axis = a.axis AND x.chunk = a.chunk')}`;

// A sheet the restore's write changed: one with a record at the current write's seq.
const CHANGED_NOW = (sheet: string) =>
  ['sheet_history_cells', 'sheet_history_sheets', 'sheet_history_axes']
    .map(
      (t) => `EXISTS (SELECT 1 FROM ${t} r JOIN sheet_history_stamp st
                        ON st.document_id = r.document_id AND st.seq = r.seq
                       WHERE r.document_id = :doc AND r.sheet_id = ${sheet})`,
    )
    .join(' OR ');

// The settings `sql` answers, with the cards' document `held` in place of theirs (null for none, undefined theirs).
function cardsKept(sql: string, held: string | null | undefined): string {
  if (held === undefined) return sql;
  return held === null
    ? `json_remove(${sql}, '$.cardsDocument')`
    : `json_set(${sql}, '$.cardsDocument', :cards)`;
}

/** The cards' document the workbook named at `mark`, null for none; undefined when its settings are as they were. */
export async function cardsDocumentAt(
  env: DocumentEnv,
  documentId: string,
  mark: number,
): Promise<string | null | undefined> {
  const row = await env.DOCUMENT_DB.prepare(
    `SELECT json_extract(settings, '$.cardsDocument') AS cards FROM sheet_history_workbook
      WHERE document_id = ? AND window >= ? ORDER BY window LIMIT 1`,
  )
    .bind(documentId, mark)
    .first<{ cards: string | null }>();
  return row ? row.cards : undefined;
}

/** The statements that put back the state at `mark` in the sheets named, inside the restorer's stamped write. */
export function versionRestoreStatements(
  env: DocumentEnv,
  restore: {
    readonly documentId: string;
    readonly mark: number;
    readonly sheetIds: readonly string[];
    readonly nonce: string;
    readonly now: number;
    readonly by: SheetPerson;
    // The cards' document to keep instead of the version's, null for none; absent, the version's comes back.
    readonly cardsDocument?: string | null;
  },
): D1PreparedStatement[] {
  const db = env.DOCUMENT_DB;
  const params = {
    doc: restore.documentId,
    mark: restore.mark,
    sheets: JSON.stringify(restore.sheetIds),
  };
  // Named parameters, each bound once by name (the room's SQL never numbers them).
  const named = (sql: string, extra: Record<string, unknown> = {}) => {
    const all: Record<string, unknown> = { ...params, ...extra };
    const order: unknown[] = [];
    const text = sql.replace(/:([a-z]+)/g, (_, name: string) => {
      if (!(name in all)) throw new Error(`restore: unbound :${name}`);
      order.push(all[name]);
      return '?';
    });
    return db.prepare(text).bind(...order);
  };
  return [
    // Cells empty at the mark: removed.
    named(
      `DELETE FROM sheet_cells AS d
        WHERE d.document_id = :doc AND EXISTS (SELECT 1 FROM sheet_history_cells c
          WHERE ${FIRST_CELL_RECORD} AND c.existed = 0
            AND c.sheet_id = d.sheet_id AND c.row_id = d.row_id AND c.col_id = d.col_id)`,
    ),
    // Cells held at the mark: as they were.
    named(
      `INSERT INTO sheet_cells (document_id, sheet_id, row_id, col_id, input, format, style_id, note)
       SELECT c.document_id, c.sheet_id, c.row_id, c.col_id, c.input, c.format, c.style_id, c.note
         FROM sheet_history_cells c WHERE ${FIRST_CELL_RECORD} AND c.existed = 1
       ON CONFLICT (document_id, sheet_id, row_id, col_id) DO UPDATE SET
         input = excluded.input, format = excluded.format, style_id = excluded.style_id, note = excluded.note`,
    ),
    // Titles and layouts as they were.
    named(
      `UPDATE sheets AS s SET
         title = (SELECT h.title FROM sheet_history_sheets h WHERE ${SHEET_RECORD}),
         layout = (SELECT h.layout FROM sheet_history_sheets h WHERE ${SHEET_RECORD})
        WHERE s.document_id = :doc AND s.id IN (SELECT value FROM json_each(:sheets))
          AND EXISTS (SELECT 1 FROM sheet_history_sheets h WHERE ${SHEET_RECORD})`,
    ),
    // Order chunks as they were: one made since goes, one changed or removed since comes back.
    named(
      `DELETE FROM sheet_axes AS d
        WHERE d.document_id = :doc AND EXISTS (SELECT 1 FROM sheet_history_axes a
          WHERE ${AXIS_RECORD} AND a.existed = 0
            AND a.sheet_id = d.sheet_id AND a.axis = d.axis AND a.chunk = d.chunk)`,
    ),
    named(
      `INSERT INTO sheet_axes (document_id, sheet_id, axis, chunk, ids)
       SELECT a.document_id, a.sheet_id, a.axis, a.chunk, a.ids
         FROM sheet_history_axes a WHERE ${AXIS_RECORD} AND a.existed = 1
       ON CONFLICT (document_id, sheet_id, axis, chunk) DO UPDATE SET ids = excluded.ids`,
    ),
    // The workbook's settings and named functions as they were.
    named(
      `UPDATE workbook AS w SET
         settings = ${cardsKept(
           `(SELECT h.settings FROM sheet_history_workbook h WHERE h.document_id = w.document_id
                       AND h.window >= :mark ORDER BY h.window LIMIT 1)`,
           restore.cardsDocument,
         )},
         functions = (SELECT h.functions FROM sheet_history_workbook h WHERE h.document_id = w.document_id
                       AND h.window >= :mark ORDER BY h.window LIMIT 1),
         rev = rev + 1, updated_at = :now
        WHERE w.document_id = :doc
          AND EXISTS (SELECT 1 FROM sheet_history_workbook h WHERE h.document_id = w.document_id
                        AND h.window >= :mark)`,
      { now: restore.now, cards: restore.cardsDocument },
    ),
    // A workbook always shows a sheet: when every sheet put back is hidden (one shown was deleted for good), the first
    // is shown (D560).
    named(
      `UPDATE sheets SET layout = json_remove(layout, '$.hidden')
        WHERE document_id = :doc AND id = :first
          AND NOT EXISTS (SELECT 1 FROM sheets x WHERE x.document_id = :doc
                            AND x.id IN (SELECT value FROM json_each(:sheets))
                            AND coalesce(json_extract(x.layout, '$.hidden'), 0) = 0)`,
      { first: restore.sheetIds[0] ?? null },
    ),
    // Each sheet the restore changed moves to a new rev, by the restorer, with its counts kept exact.
    named(
      `UPDATE sheets AS s SET rev = rev + 1, write_nonce = :nonce, updated_at = :now, updated_by = :by,
         cell_count = (SELECT count(*) FROM sheet_cells c WHERE c.document_id = s.document_id AND c.sheet_id = s.id),
         cell_bytes = (SELECT coalesce(sum(coalesce(length(c.input), 0) + coalesce(length(${cellFormatSql('c')}), 0)
                         + coalesce(length(c.note), 0)), 0)
                         FROM sheet_cells c WHERE c.document_id = s.document_id AND c.sheet_id = s.id)
        WHERE s.document_id = :doc AND s.id IN (SELECT value FROM json_each(:sheets)) AND (${CHANGED_NOW('s.id')})`,
      { nonce: restore.nonce, now: restore.now, by: JSON.stringify(restore.by) },
    ),
    named('UPDATE document SET saved_at = max(saved_at, :now) WHERE id = :doc', {
      now: restore.now,
    }),
  ];
}

/** The document's tab order after a restore: the tabs removed gone, each tab of the version's sheets (`shapeTabs`, in
 *  its order) put back after the one before it, and the version's sheets in the places its sheets now hold, in its
 *  order. Every other tab keeps its place. */
export function restoredTabOrder(
  order: readonly string[],
  removed: ReadonlySet<string>,
  shapeTabs: readonly string[],
): string[] {
  const list = order.filter((id) => !removed.has(id));
  const inShape = new Set(shapeTabs);
  shapeTabs.forEach((tab, i) => {
    if (list.includes(tab)) return;
    const before = shapeTabs
      .slice(0, i)
      .reverse()
      .find((t) => list.includes(t));
    const first = list.findIndex((t) => inShape.has(t));
    list.splice(before ? list.indexOf(before) + 1 : first === -1 ? list.length : first, 0, tab);
  });
  let next = 0;
  return list.map((t) => (inShape.has(t) ? shapeTabs[next++]! : t));
}
