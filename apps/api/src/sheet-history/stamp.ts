// The current write (docs/specs/029-sheets/sheet-store.md "History", "Who and when"): a write's batch stamps it first
// and closes it last, so every record the triggers (schema.ts) write in between carries the write's seq and writer.
// Closing it takes an automatic version when the write ends a window (D546), counts the history's bytes, and moves
// the seq on with no writer, so a writer that stamps none (the sweep, the migration) is recorded apart, unrecorded.
// Statements only, for the writer's own batch: a batch that lands nothing keeps no writer, as its write changed
// nothing.
import {
  SHEET_HISTORY_CELL_BYTES,
  SHEET_VERSION_EVERY_MS,
  SHEET_VERSION_EVERY_WRITES,
  type SheetPerson,
} from '@livedoc/sheets';
import type { DocumentEnv } from '../types';

/** Who a version or a write is by; null for none (an automatic version, an unrecorded writer). */
export type HistoryPerson = Pick<SheetPerson, 'id' | 'name' | 'color'> | null;

const by = (p: HistoryPerson) => [p?.id ?? null, p?.name ?? null, p?.color ?? null];

// The records a write left, by seq: whether any, and their bytes. Every record table carries `seq`.
export const RECORD_TABLES = [
  'sheet_history_cells',
  'sheet_history_sheets',
  'sheet_history_axes',
  'sheet_history_workbook',
] as const;
export const RECORD_BYTES: Record<(typeof RECORD_TABLES)[number], string> = {
  // A cell's record weighs as measured (D545) plus what it holds past its ids.
  sheet_history_cells: `${SHEET_HISTORY_CELL_BYTES} + coalesce(length(input), 0) + coalesce(length(format), 0)
    + coalesce(length(note), 0)`,
  sheet_history_sheets: `${SHEET_HISTORY_CELL_BYTES} + coalesce(length(title), 0) + coalesce(length(layout), 0)`,
  sheet_history_axes: `${SHEET_HISTORY_CELL_BYTES} + coalesce(length(ids), 0)`,
  sheet_history_workbook: `${SHEET_HISTORY_CELL_BYTES} + length(settings) + coalesce(length(functions), 0)`,
};

const recordsAt = (seq: string) =>
  RECORD_TABLES.map(
    (t) => `EXISTS (SELECT 1 FROM ${t} r WHERE r.document_id = s.document_id AND r.seq = ${seq})`,
  ).join(' OR ');

// The bytes of the records since the last stamped write: the unstamped ones (seq - 1) and this write's.
const bytesSince = RECORD_TABLES.map(
  (t) =>
    `coalesce((SELECT sum(${RECORD_BYTES[t]}) FROM ${t} r
               WHERE r.document_id = s.document_id AND r.seq >= s.seq - 1 AND r.seq <= s.seq), 0)`,
).join(' + ');

/** The writers since the window up to the stamp's seq, in the order they first wrote, as a JSON array of
 *  `{ key, name, color }`, with one unrecorded editor (all null) when records carry no stamped writer. */
export const EDITORS_SINCE_WINDOW = `(
  SELECT coalesce(json_group_array(json_object('key', key, 'name', name, 'color', color)), '[]') FROM (
    SELECT key, name, color FROM (
      SELECT w.by_key AS key, w.by_name AS name, w.by_color AS color, min(w.seq) AS first
        FROM sheet_history_writes w
       WHERE w.document_id = s.document_id AND w.seq > s.window AND w.seq <= s.seq AND w.by_key IS NOT NULL
       GROUP BY w.by_key ORDER BY first
    )
    UNION ALL
    SELECT NULL, NULL, NULL WHERE EXISTS (
      SELECT 1 FROM sheet_history_cells c
       WHERE c.document_id = s.document_id AND c.seq > s.window AND c.seq <= s.seq
         AND NOT EXISTS (SELECT 1 FROM sheet_history_writes w
                          WHERE w.document_id = c.document_id AND w.seq = c.seq AND w.by_key IS NOT NULL))
  )
)`;

/** The workbook's shape now: its sheets in tab order, each its id, tab and title, as a JSON array. */
export const SHAPE_NOW = `(
  SELECT coalesce(json_group_array(json_object('id', id, 'tabId', tab_id, 'title', title)), '[]') FROM (
    SELECT sh.id, sh.tab_id, sh.title FROM sheets sh
      JOIN document_tabs dt ON dt.document_id = sh.document_id AND dt.tab_id = sh.tab_id
     WHERE sh.document_id = s.document_id ORDER BY dt.order_index
  )
)`;

export type VersionTake = {
  readonly id: string;
  readonly kind: 'automatic' | 'named';
  readonly name: string | null;
  readonly at: number;
  readonly by: HistoryPerson;
  readonly restoredFrom: string | null;
};

/** Takes a version at the stamp's seq, when `when` (SQL over the stamp `s`) holds, then makes it the window. */
export function takeVersionStatements(
  env: DocumentEnv,
  documentId: string,
  take: VersionTake,
  when = '1',
): D1PreparedStatement[] {
  return [
    env.DOCUMENT_DB.prepare(
      `INSERT INTO sheet_versions (document_id, seq, id, kind, name, taken_at, taken_by_key, taken_by_name,
                                   taken_by_color, restored_from, editors, shape)
       SELECT s.document_id, s.seq, ?, ?, ?, ?, ?, ?, ?, ?, ${EDITORS_SINCE_WINDOW}, ${SHAPE_NOW}
         FROM sheet_history_stamp s
        WHERE s.document_id = ? AND (${when})
          AND NOT EXISTS (SELECT 1 FROM sheet_versions v WHERE v.document_id = s.document_id AND v.seq = s.seq)`,
    ).bind(take.id, take.kind, take.name, take.at, ...by(take.by), take.restoredFrom, documentId),
    env.DOCUMENT_DB.prepare(
      `UPDATE sheet_history_stamp AS s SET window = seq
        WHERE s.document_id = ?
          AND EXISTS (SELECT 1 FROM sheet_versions v WHERE v.document_id = s.document_id AND v.seq = s.seq)`,
    ).bind(documentId),
  ];
}

// A window ends with the write that is its SHEET_VERSION_EVERY_WRITES-th, or that comes SHEET_VERSION_EVERY_MS
// after its first (D546).
const windowEnds = (now: number) => `s.seq > s.window AND (
  (SELECT count(*) FROM sheet_history_writes w WHERE w.document_id = s.document_id AND w.seq > s.window)
    >= ${SHEET_VERSION_EVERY_WRITES}
  OR ${Math.trunc(now)} - (SELECT min(w.at) FROM sheet_history_writes w
                             WHERE w.document_id = s.document_id AND w.seq > s.window)
    >= ${SHEET_VERSION_EVERY_MS}
)`;

export type HistoryStamp = {
  /** First in the batch: the write's seq and writer. */
  readonly start: D1PreparedStatement[];
  /** Last in the batch: the automatic version, the bytes, the seq moved on. */
  readonly end: D1PreparedStatement[];
};

/** The statements a spreadsheet's write wraps its batch in. A document with no history (a Plan document) has no
 *  stamp row, so each writes nothing. `versionId` names the automatic version the write may end its window with. */
export function historyStamp(
  env: DocumentEnv,
  documentId: string,
  writer: HistoryPerson,
  now: number,
  versionId: string = crypto.randomUUID(),
): HistoryStamp {
  const db = env.DOCUMENT_DB;
  return {
    start: [
      db
        .prepare(
          `UPDATE sheet_history_stamp SET seq = seq + 1, at = ?, by_key = ?, by_name = ?, by_color = ?
            WHERE document_id = ? AND recording = 1`,
        )
        .bind(now, ...by(writer), documentId),
      db
        .prepare(
          `INSERT INTO sheet_history_writes (document_id, seq, at, by_key, by_name, by_color)
           SELECT document_id, seq, at, by_key, by_name, by_color FROM sheet_history_stamp
            WHERE document_id = ? AND recording = 1`,
        )
        .bind(documentId),
    ],
    end: [
      // A write that left no record changed nothing: it is no one's edit.
      db
        .prepare(
          `DELETE FROM sheet_history_writes AS w
            WHERE w.document_id = ?
              AND w.seq = (SELECT seq FROM sheet_history_stamp WHERE document_id = w.document_id)
              AND NOT EXISTS (SELECT 1 FROM sheet_history_stamp s WHERE s.document_id = w.document_id
                                AND (${recordsAt('s.seq')}))`,
        )
        .bind(documentId),
      ...takeVersionStatements(
        env,
        documentId,
        { id: versionId, kind: 'automatic', name: null, at: now, by: null, restoredFrom: null },
        windowEnds(now),
      ),
      db
        .prepare(
          `UPDATE sheet_history_stamp AS s
              SET bytes = bytes + ${bytesSince}, seq = seq + 1, by_key = NULL, by_name = NULL, by_color = NULL
            WHERE s.document_id = ? AND s.recording = 1`,
        )
        .bind(documentId),
    ],
  };
}

/** A batch wrapped in the history's current write, by `writer`. */
export function stampedBatch(
  env: DocumentEnv,
  documentId: string,
  writer: HistoryPerson,
  now: number,
  statements: readonly D1PreparedStatement[],
): D1PreparedStatement[] {
  const stamp = historyStamp(env, documentId, writer, now);
  return [...stamp.start, ...statements, ...stamp.end];
}

const HISTORY_TABLES = [
  ...RECORD_TABLES,
  'sheet_history_writes',
  'sheet_versions',
  'sheet_history_trim',
] as const;

/** Pauses (or resumes) the history: a writer no one made, whose writes no version should hold (the migration). */
export function historyRecordingStatement(
  env: DocumentEnv,
  documentId: string,
  on: boolean,
): D1PreparedStatement {
  return env.DOCUMENT_DB.prepare(
    'UPDATE sheet_history_stamp SET recording = ? WHERE document_id = ?',
  ).bind(on ? 1 : 0, documentId);
}

/** The history emptied and recording again: a spreadsheet made by the migration starts with none. */
export function historyResetStatements(
  env: DocumentEnv,
  documentId: string,
): D1PreparedStatement[] {
  return [
    ...HISTORY_TABLES.map((t) =>
      env.DOCUMENT_DB.prepare(`DELETE FROM ${t} WHERE document_id = ?`).bind(documentId),
    ),
    env.DOCUMENT_DB.prepare(
      `UPDATE sheet_history_stamp SET seq = 0, window = 0, at = 0, by_key = NULL, by_name = NULL, by_color = NULL,
              recording = 1, bytes = 0
        WHERE document_id = ?`,
    ).bind(documentId),
  ];
}

/** A sheet deleted for good takes its records with it; a version that held it reads without it. */
export function historySheetGoneStatements(
  env: DocumentEnv,
  documentId: string,
  sheetId: string,
): D1PreparedStatement[] {
  return (['sheet_history_cells', 'sheet_history_sheets', 'sheet_history_axes'] as const).map((t) =>
    env.DOCUMENT_DB.prepare(`DELETE FROM ${t} WHERE document_id = ? AND sheet_id = ?`).bind(
      documentId,
      sheetId,
    ),
  );
}

/** Whether the batch, ending with a stamp's `end`, took an automatic version (its insert is third from the end). */
export function versionTakenIn(results: readonly D1Result[]): boolean {
  return (results[results.length - 3]?.meta.changes ?? 0) > 0;
}
