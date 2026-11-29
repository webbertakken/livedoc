// The writes a notice window holds (docs/specs/029-sheets/settings.md "Notification rules", When the email goes): read
// from the spreadsheet's history log (sheet-history/schema.ts), gathered by writer, so an email of a day's typing reads
// a handful of rows, never the cells themselves. Only what a write replaced is counted, never what it holds.
import type { DocumentEnv } from '../types';
import type { SheetNames, WriterActivity } from './notice-lines';

/** The newest write the history holds whole: a stamped write's batch ends by moving the stamp's seq one past it. */
export async function newestWriteSeq(env: DocumentEnv, documentId: string): Promise<number | null> {
  const row = await env.DOCUMENT_DB.prepare(
    'SELECT seq FROM sheet_history_stamp WHERE document_id = ?',
  )
    .bind(documentId)
    .first<{ seq: number }>();
  return row ? row.seq - 1 : null;
}

/** The last write stored at or before `at`: where a rule saved then starts hearing. */
export async function writeSeqAt(
  env: DocumentEnv,
  documentId: string,
  at: number,
): Promise<number> {
  const row = await env.DOCUMENT_DB.prepare(
    'SELECT coalesce(max(seq), 0) AS seq FROM sheet_history_writes WHERE document_id = ? AND at <= ?',
  )
    .bind(documentId, at)
    .first<{ seq: number }>();
  return row?.seq ?? 0;
}

type WriterRow = { key: string | null; name: string | null; first: number; writes: number };
type CellRow = { key: string | null; sheet_id: string; cells: number };
type SheetRow = { key: string | null; sheet_id: string };
type KeyRow = { key: string | null };

// A record's writer: the write its seq names, or none where the history names none (an unstamped writer).
const WRITER_OF = (table: string) => `
  FROM ${table} r
  LEFT JOIN sheet_history_writes w ON w.document_id = r.document_id AND w.seq = r.seq
 WHERE r.document_id = ?1 AND r.seq > ?2 AND r.seq <= ?3`;

/** Each writer's writes after `after` up to `through`, in the order they first wrote. */
export async function readActivity(
  env: DocumentEnv,
  documentId: string,
  after: number,
  through: number,
): Promise<WriterActivity[]> {
  const db = env.DOCUMENT_DB;
  const [writers, cells, sheets, workbook] = await db.batch([
    db
      .prepare(
        `SELECT w.by_key AS key,
                (SELECT x.by_name FROM sheet_history_writes x
                  WHERE x.document_id = w.document_id AND x.by_key IS w.by_key AND x.seq > ?2 AND x.seq <= ?3
                  ORDER BY x.seq DESC LIMIT 1) AS name,
                min(w.seq) AS first, count(*) AS writes
           FROM sheet_history_writes w
          WHERE w.document_id = ?1 AND w.seq > ?2 AND w.seq <= ?3
          GROUP BY w.by_key`,
      )
      .bind(documentId, after, through),
    db
      .prepare(
        `SELECT w.by_key AS key, r.sheet_id, count(*) AS cells ${WRITER_OF('sheet_history_cells')}
          GROUP BY w.by_key, r.sheet_id`,
      )
      .bind(documentId, after, through),
    db
      .prepare(
        `SELECT DISTINCT w.by_key AS key, r.sheet_id ${WRITER_OF('sheet_history_sheets')}
         UNION
         SELECT DISTINCT w.by_key AS key, r.sheet_id ${WRITER_OF('sheet_history_axes')}`,
      )
      .bind(documentId, after, through),
    db
      .prepare(`SELECT DISTINCT w.by_key AS key ${WRITER_OF('sheet_history_workbook')}`)
      .bind(documentId, after, through),
  ]);
  const byKey = new Map<
    string | null,
    WriterActivity & { cells: Map<string, number>; sheets: Set<string> }
  >();
  const of = (key: string | null) => {
    let found = byKey.get(key);
    if (!found) {
      // Records with no write of their own: an unstamped writer, told as Someone after everyone named.
      found = {
        key,
        name: null,
        first: Number.MAX_SAFE_INTEGER,
        writes: 0,
        cells: new Map(),
        sheets: new Set(),
        workbook: false,
      };
      byKey.set(key, found);
    }
    return found;
  };
  for (const r of (writers?.results ?? []) as WriterRow[])
    byKey.set(r.key, { ...r, cells: new Map(), sheets: new Set(), workbook: false });
  for (const r of (cells?.results ?? []) as CellRow[]) of(r.key).cells.set(r.sheet_id, r.cells);
  for (const r of (sheets?.results ?? []) as SheetRow[]) of(r.key).sheets.add(r.sheet_id);
  for (const r of (workbook?.results ?? []) as KeyRow[])
    byKey.set(r.key, { ...of(r.key), workbook: true });
  return [...byKey.values()].sort((a, b) => a.first - b.first);
}

/** The spreadsheet's sheets now, kept ones included (a deleted sheet stays stored until the sweep). */
export async function sheetNames(env: DocumentEnv, documentId: string): Promise<SheetNames> {
  const { results } = await env.DOCUMENT_DB.prepare(
    'SELECT id, tab_id, title FROM sheets WHERE document_id = ?',
  )
    .bind(documentId)
    .all<{ id: string; tab_id: string; title: string }>();
  return new Map((results ?? []).map((r) => [r.id, { title: r.title, tabId: r.tab_id }]));
}
