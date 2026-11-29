// Keeping a spreadsheet's history within bounds (docs/specs/029-sheets/sheet-store.md "Trimming"): thinning old
// automatic versions (D546), the cap (D547) and the cut a write too large makes (D548). Dropping a version keeps every
// kept one reading whole: its window's records move to the version before it where that one has none, and the log
// between the versions either side keeps one record a cell: the earliest (what the span replaced), carrying the
// span's last write of the cell (who left what follows it).
import {
  SHEET_AUTO_VERSIONS_MAX,
  SHEET_HISTORY_MAX_BYTES,
  SHEET_VERSION_KEEP_ALL_DAYS,
} from '@livedoc/sheets';
import type { DocumentEnv } from '../types';
import { historyResetStatements, RECORD_BYTES, RECORD_TABLES } from './stamp';
import type { HistoryEditor } from './versions';

const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_TABLES = [
  'sheet_history_sheets',
  'sheet_history_axes',
  'sheet_history_workbook',
] as const;
const CELL_KEY =
  'x.document_id = c.document_id AND x.sheet_id = c.sheet_id AND x.row_id = c.row_id AND x.col_id = c.col_id';

type Mark = {
  id: string;
  seq: number;
  kind: 'automatic' | 'named';
  taken_at: number;
  editors: string;
};

function log(event: string, fields: Record<string, unknown>) {
  console.info(`[sheet-history] ${event}`, fields);
}

async function marks(env: DocumentEnv, documentId: string): Promise<Mark[]> {
  return (
    await env.DOCUMENT_DB.prepare(
      'SELECT id, seq, kind, taken_at, editors FROM sheet_versions WHERE document_id = ? ORDER BY seq',
    )
      .bind(documentId)
      .all<Mark>()
  ).results;
}

const mergeEditors = (into: string, from: string): string => {
  const kept = JSON.parse(into) as HistoryEditor[];
  for (const e of JSON.parse(from) as HistoryEditor[])
    if (!kept.some((k) => k.key === e.key)) kept.push(e);
  return JSON.stringify(kept);
};

/** The statements that drop version `m`, with `p` and `n` the kept versions either side (null: none). */
function dropStatements(
  env: DocumentEnv,
  documentId: string,
  m: Mark,
  p: Mark | null,
  n: Mark | null,
): D1PreparedStatement[] {
  const db = env.DOCUMENT_DB;
  const out: D1PreparedStatement[] = [
    db
      .prepare('DELETE FROM sheet_versions WHERE document_id = ? AND id = ?')
      .bind(documentId, m.id),
  ];
  if (n)
    out.push(
      db
        .prepare('UPDATE sheet_versions SET editors = ? WHERE document_id = ? AND id = ?')
        .bind(mergeEditors(n.editors, m.editors), documentId, n.id),
    );
  if (!p) {
    // The oldest goes: no version reads anything at or before the next one's mark but through its own records.
    const floor = n?.seq ?? Number.MAX_SAFE_INTEGER;
    for (const t of WINDOW_TABLES)
      out.push(
        db.prepare(`DELETE FROM ${t} WHERE document_id = ? AND window < ?`).bind(documentId, floor),
      );
    out.push(
      db
        .prepare('DELETE FROM sheet_history_cells WHERE document_id = ? AND seq <= ?')
        .bind(documentId, floor),
      db
        .prepare('DELETE FROM sheet_history_writes WHERE document_id = ? AND seq <= ?')
        .bind(documentId, floor),
    );
    return out;
  }
  // m's window records hold the state at m, which is p's where p has none of its own.
  for (const t of WINDOW_TABLES)
    out.push(
      db
        .prepare(`UPDATE OR IGNORE ${t} SET window = ? WHERE document_id = ? AND window = ?`)
        .bind(p.seq, documentId, m.seq),
      db.prepare(`DELETE FROM ${t} WHERE document_id = ? AND window = ?`).bind(documentId, m.seq),
    );
  // The log in (p, n]: one record a cell, the earliest's content under the last write's seq.
  const hi = n?.seq ?? Number.MAX_SAFE_INTEGER;
  const span = 'c.document_id = ? AND c.seq > ? AND c.seq <= ?';
  const inSpan = `x.seq > ${p.seq} AND x.seq <= ${hi}`;
  out.push(
    db
      .prepare(
        `DELETE FROM sheet_history_cells AS c WHERE ${span}
           AND c.seq > (SELECT min(x.seq) FROM sheet_history_cells x WHERE ${CELL_KEY} AND ${inSpan})
           AND c.seq < (SELECT max(x.seq) FROM sheet_history_cells x WHERE ${CELL_KEY} AND ${inSpan})`,
      )
      .bind(documentId, p.seq, hi),
    db
      .prepare(
        `UPDATE sheet_history_cells AS c
            SET seq = (SELECT max(x.seq) FROM sheet_history_cells x WHERE ${CELL_KEY} AND ${inSpan})
          WHERE ${span}
            AND c.seq = (SELECT min(x.seq) FROM sheet_history_cells x WHERE ${CELL_KEY} AND ${inSpan})
            AND c.seq < (SELECT max(x.seq) FROM sheet_history_cells x WHERE ${CELL_KEY} AND ${inSpan})`,
      )
      .bind(documentId, p.seq, hi),
    // The record that was the span's last now shares its seq with the earliest's content: it goes.
    db
      .prepare(
        `DELETE FROM sheet_history_cells AS c WHERE ${span}
           AND EXISTS (SELECT 1 FROM sheet_history_cells x WHERE ${CELL_KEY} AND x.seq = c.seq
                         AND x.rowid < c.rowid)`,
      )
      .bind(documentId, p.seq, hi),
  );
  return out;
}

async function drop(env: DocumentEnv, documentId: string, all: Mark[], m: Mark): Promise<Mark[]> {
  const at = all.indexOf(m);
  const p = all[at - 1] ?? null;
  const n = all[at + 1] ?? null;
  await env.DOCUMENT_DB.batch(dropStatements(env, documentId, m, p, n));
  return marks(env, documentId);
}

/** Which automatic versions thinning drops (D546): past the keep-all days, all but the newest of each UTC day;
 *  then the oldest while there are more than the most kept. Pure, for its tests. */
export function versionsToThin(all: readonly Mark[], now: number): Mark[] {
  const cutoff = now - SHEET_VERSION_KEEP_ALL_DAYS * DAY_MS;
  const newestOfDay = new Map<number, Mark>();
  for (const v of all)
    if (v.kind === 'automatic' && v.taken_at < cutoff)
      newestOfDay.set(Math.floor(v.taken_at / DAY_MS), v);
  const thinned = all.filter(
    (v) =>
      v.kind === 'automatic' &&
      v.taken_at < cutoff &&
      newestOfDay.get(Math.floor(v.taken_at / DAY_MS)) !== v,
  );
  const autos = all.filter((v) => v.kind === 'automatic' && !thinned.includes(v));
  return [...thinned, ...autos.slice(0, Math.max(0, autos.length - SHEET_AUTO_VERSIONS_MAX))];
}

async function historyBytes(env: DocumentEnv, documentId: string): Promise<number> {
  const row = await env.DOCUMENT_DB.prepare(
    'SELECT bytes FROM sheet_history_stamp WHERE document_id = ?',
  )
    .bind(documentId)
    .first<{ bytes: number }>();
  return row?.bytes ?? 0;
}

/** Recounts the history's bytes from what it holds (after a cap's drops). */
async function recount(env: DocumentEnv, documentId: string): Promise<number> {
  const sums = RECORD_TABLES.map(
    (t) => `coalesce((SELECT sum(${RECORD_BYTES[t]}) FROM ${t} WHERE document_id = ?), 0)`,
  ).join(' + ');
  const row = await env.DOCUMENT_DB.prepare(
    `UPDATE sheet_history_stamp SET bytes = ${sums} WHERE document_id = ? RETURNING bytes`,
  )
    .bind(...RECORD_TABLES.map(() => documentId), documentId)
    .first<{ bytes: number }>();
  return row?.bytes ?? 0;
}

/** Thins and caps the history, after a version is taken; a failure is logged, never thrown (the write landed). */
export async function maintainSheetHistory(
  env: DocumentEnv,
  documentId: string,
  now: number,
): Promise<void> {
  try {
    await maintain(env, documentId, now);
  } catch (err) {
    console.error('[sheet-history] maintain-failed', { documentId, error: String(err) });
  }
}

async function maintain(env: DocumentEnv, documentId: string, now: number): Promise<void> {
  let all = await marks(env, documentId);
  const thin = versionsToThin(all, now);
  for (const m of thin)
    all = await drop(
      env,
      documentId,
      all,
      all.find((v) => v.id === m.id)!,
    );
  if (thin.length > 0) log('thinned', { documentId, count: thin.length });
  if ((await historyBytes(env, documentId)) <= SHEET_HISTORY_MAX_BYTES) return;
  let bytes = await recount(env, documentId);
  let removed = 0;
  // The oldest go first, automatic before named (D547); the newest is the last to go.
  while (bytes > SHEET_HISTORY_MAX_BYTES && all.length > 0) {
    all = await drop(env, documentId, all, all.find((v) => v.kind === 'automatic') ?? all[0]!);
    removed++;
    bytes = await recount(env, documentId);
  }
  if (removed > 0 || bytes > SHEET_HISTORY_MAX_BYTES) {
    await trimmed(env, documentId, now, 'cap');
    log('trimmed', { documentId, why: 'cap', versions: removed, bytes });
  }
}

async function trimmed(
  env: DocumentEnv,
  documentId: string,
  at: number,
  why: 'cap' | 'write_too_large',
) {
  await env.DOCUMENT_DB.prepare(
    `INSERT INTO sheet_history_trim (document_id, at, why) VALUES (?, ?, ?)
     ON CONFLICT (document_id) DO UPDATE SET at = excluded.at, why = excluded.why`,
  )
    .bind(documentId, at, why)
    .run();
}

/** The cut a write too large makes (D548), in the write's own batch, before it: the history emptied and paused
 *  for the write, then (`after`) recording again and marked trimmed. */
export function historyCutStatements(
  env: DocumentEnv,
  documentId: string,
  now: number,
): { before: D1PreparedStatement[]; after: D1PreparedStatement[] } {
  const db = env.DOCUMENT_DB;
  return {
    before: [
      ...historyResetStatements(env, documentId),
      db
        .prepare('UPDATE sheet_history_stamp SET recording = 0 WHERE document_id = ?')
        .bind(documentId),
    ],
    after: [
      db
        .prepare('UPDATE sheet_history_stamp SET recording = 1 WHERE document_id = ?')
        .bind(documentId),
      db
        .prepare(
          `INSERT INTO sheet_history_trim (document_id, at, why)
           SELECT document_id, ?, 'write_too_large' FROM sheet_history_stamp WHERE document_id = ?
           ON CONFLICT (document_id) DO UPDATE SET at = excluded.at, why = excluded.why`,
        )
        .bind(now, documentId),
    ],
  };
}
